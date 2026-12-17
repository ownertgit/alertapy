import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatParaguayTime } from '../lib/paraguayTime';
import {
  evaluateDepartmentHazards,
  findUpcomingDepartmentRisk,
  projectDepartmentWeatherAtHour,
  type AdvanceWarningSummary,
  type DepartmentWeather,
  type HazardSeverity,
  type HazardType,
  type SimulationScenario,
  type UserAlertPreferences,
} from '../services/weatherService';
import { SEVERITY_RANK } from '../lib/severity';
import { sirenAudio } from '../services/sirenAudio';
import {
  getNotificationPermissionState,
  registerAlertServiceWorker,
  requestPushPermission,
  sendBrowserPushNotification,
  type AlertLogItem,
} from '../services/pushService';
import {
  loadPersistedAlertTracks,
  savePersistedAlertTracks,
  type AlertTrackMap,
} from '../services/alertDispatchState';
import {
  getStaleAlertsBannerMessage,
  processAlertEngineCycle,
} from '../services/alertEngineCoordinator';
import type { ToastNotice } from '../services/weatherTypes';

export type { ToastNotice };

const ALERT_LOG_KEY = 'alertapy_alert_log_v1';
const MAX_LOG_ENTRIES = 50;

function loadCachedAlertLog(): AlertLogItem[] {
  try {
    const raw = localStorage.getItem(ALERT_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_LOG_ENTRIES) : [];
  } catch {
    return [];
  }
}

export function useAlertEngine(
  rawWeather: DepartmentWeather[],
  customPoint: DepartmentWeather | null,
  selectedDeptId: string,
  forecastHourOffset: number,
  simulation: SimulationScenario | null,
  simulatedDepartments: DepartmentWeather[],
  prefs: UserAlertPreferences,
  updatePrefs: (next: UserAlertPreferences) => void
) {
  const [sirenPlaying, setSirenPlaying] = useState<boolean>(false);
  const [sirenBlocked, setSirenBlocked] = useState<boolean>(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [alertLog, setAlertLog] = useState<AlertLogItem[]>(loadCachedAlertLog);
  const [toastNotice, setToastNotice] = useState<ToastNotice | null>(null);
  const [clockNow, setClockNow] = useState<number>(() => Date.now());

  const liveTracksRef = useRef<AlertTrackMap>(loadPersistedAlertTracks());
  const simTracksRef = useRef<AlertTrackMap>({});
  const lastManualSirenAtRef = useRef<number>(0);

  useEffect(() => {
    registerAlertServiceWorker();
    const unsubPlay = sirenAudio.subscribe(setSirenPlaying);
    const unsubBlock = sirenAudio.subscribeBlocked(setSirenBlocked);
    const clockTimer = window.setInterval(() => {
      setClockNow(Date.now());
    }, 60_000);
    return () => {
      unsubPlay();
      unsubBlock();
      window.clearInterval(clockTimer);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(ALERT_LOG_KEY, JSON.stringify(alertLog.slice(0, MAX_LOG_ENTRIES)));
    } catch {
      // Ignore storage quota errors
    }
  }, [alertLog]);

  const evaluatedLiveWeather = useMemo(() => {
    if (rawWeather.length === 0) return [];
    return rawWeather.map((dw) => evaluateDepartmentHazards(dw, prefs));
  }, [rawWeather, prefs]);

  const liveOrSimDepartments = simulation ? simulatedDepartments : evaluatedLiveWeather;

  const departments = useMemo(() => {
    if (forecastHourOffset <= 0) return liveOrSimDepartments;
    return liveOrSimDepartments.map((dw) =>
      projectDepartmentWeatherAtHour(dw, forecastHourOffset, prefs)
    );
  }, [liveOrSimDepartments, forecastHourOffset, prefs]);

  const projectedCustomPoint = useMemo(() => {
    if (!customPoint) return null;
    if (forecastHourOffset <= 0) return evaluateDepartmentHazards(customPoint, prefs);
    return projectDepartmentWeatherAtHour(customPoint, forecastHourOffset, prefs);
  }, [customPoint, forecastHourOffset, prefs]);

  const upcomingRiskByDept = useMemo(() => {
    const map: Record<string, AdvanceWarningSummary> = {};
    for (const dw of liveOrSimDepartments) {
      const warning = findUpcomingDepartmentRisk(dw, prefs, {
        minLeadHours: 2,
        requireMonitored: false,
      });
      if (warning) {
        map[dw.department.id] = warning;
      }
    }
    return map;
  }, [liveOrSimDepartments, prefs]);

  const advanceWarnings = useMemo(() => {
    return prefs.monitoredDepartmentIds
      .map((id) => upcomingRiskByDept[id])
      .filter((w): w is AdvanceWarningSummary => Boolean(w))
      .sort((a, b) => {
        const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
        if (sevDiff !== 0) return sevDiff;
        return a.leadHours - b.leadHours;
      });
  }, [upcomingRiskByDept, prefs.monitoredDepartmentIds]);

  const staleAlertsBanner = useMemo(() => {
    return getStaleAlertsBannerMessage(
      evaluatedLiveWeather,
      prefs,
      Boolean(simulation),
      clockNow
    );
  }, [evaluatedLiveWeather, prefs, simulation, clockNow]);

  useEffect(() => {
    if (liveOrSimDepartments.length === 0) return;

    const now = Date.now();
    const isSimMode = Boolean(simulation);
    const tracks = isSimMode ? simTracksRef.current : liveTracksRef.current;

    void processAlertEngineCycle(
      {
        departments: liveOrSimDepartments,
        prefs,
        isSimMode,
        tracks,
        pushPermission,
        now,
        lastManualSirenAt: lastManualSirenAtRef.current,
      },
      {
        sendPush: sendBrowserPushNotification,
        startSiren: (tone, volume, durationMs) => {
          sirenAudio.start(tone, volume, durationMs);
        },
        onToast: setToastNotice,
        onAppendLog: (item) => {
          setAlertLog((prev) => [item, ...prev].slice(0, MAX_LOG_ENTRIES));
        },
        saveTracks: savePersistedAlertTracks,
      }
    );
  }, [liveOrSimDepartments, prefs, simulation, pushPermission, clockNow]);

  const handleRequestPush = useCallback(async () => {
    await sirenAudio.unlockAudio();
    if (pushPermission === 'granted') {
      const nextEnabled = !prefs.pushEnabled;
      updatePrefs({ ...prefs, pushEnabled: nextEnabled });
      setToastNotice({
        title: nextEnabled ? 'Avisos en Pantalla Activados' : 'Avisos en Pantalla Pausados',
        body: nextEnabled
          ? 'Tu dispositivo volverá a emitir notificaciones del sistema cuando la gravedad suba.'
          : 'Se pausaron las notificaciones del sistema; el monitoreo en pantalla continúa activo.',
        severity: 'normal',
      });
      return;
    }

    const res = await requestPushPermission();
    setPushPermission(res);
    if (res === 'granted') {
      updatePrefs({ ...prefs, pushEnabled: true });
      await sendBrowserPushNotification(
        'AlertaPy · Avisos en Pantalla Activados',
        'Recibirás avisos en pantalla con la app abierta para tormentas, raudales, ráfagas fuertes y riesgos estimados de tornado y electrocución.',
        'alertapy-welcome',
        selectedDeptId
      );
      setToastNotice({
        title: 'Avisos en Pantalla Activados',
        body: 'Tu dispositivo recibirá avisos mientras la aplicación esté abierta para los departamentos seleccionados.',
        severity: 'normal',
      });
    }
  }, [prefs, pushPermission, selectedDeptId, updatePrefs]);

  const handleSendTestPush = useCallback(async () => {
    await sirenAudio.unlockAudio();
    const target =
      departments.find((d) => d.department.id === selectedDeptId) ?? departments[0];
    const deptId = target?.department.id ?? 'asuncion';
    const deptName = target ? target.department.name : 'Asunción';
    const title = `[PRUEBA] AlertaPy · ${deptName}`;
    const body =
      'Ráfagas de 82 km/h y riesgo estimado alto de electrocución por cables caídos en raudales. Aléjese de postes y agua acumulada (ANDE 160).';
    const sent = prefs.pushEnabled
      ? await sendBrowserPushNotification(title, body, 'alertapy-test', deptId)
      : false;
    setToastNotice({
      title: sent ? 'Aviso enviado al sistema' : 'Aviso en pantalla (notificaciones desactivadas o sin permiso)',
      body,
      severity: 'peligro',
    });
    setAlertLog((prev) =>
      [
        {
          id: `test-${Date.now()}`,
          timestamp: formatParaguayTime(Date.now(), { includeSeconds: true }),
          departmentId: deptId,
          departmentName: deptName,
          severity: 'peligro' as HazardSeverity,
          title,
          body,
          hazards: ['Prueba de Aviso en Pantalla'],
          pushDispatched: sent,
          sirenTriggered: false,
        },
        ...prev,
      ].slice(0, MAX_LOG_ENTRIES)
    );
  }, [departments, prefs.pushEnabled, selectedDeptId]);

  const handleDispatchAlarm = useCallback(
    async (params: {
      targetId: string;
      targetName: string;
      hazardType: HazardType | 'general';
      severity: HazardSeverity;
      title: string;
      body: string;
      soundSiren: boolean;
    }): Promise<boolean> => {
      await sirenAudio.unlockAudio();
      let sent = false;
      if (prefs.pushEnabled && pushPermission === 'granted') {
        sent = await sendBrowserPushNotification(
          params.title,
          params.body,
          `alarm-dispatch-${Date.now()}`,
          params.targetId !== 'all' ? params.targetId : undefined
        );
      }

      const sirenWillSound = params.soundSiren && prefs.sirenEnabled;
      if (sirenWillSound) {
        lastManualSirenAtRef.current = Date.now();
        sirenAudio.start(prefs.sirenTone, prefs.sirenVolume, 25000);
      }

      const logItem: AlertLogItem = {
        id: `dispatch-${Date.now()}`,
        timestamp: formatParaguayTime(Date.now(), { includeSeconds: true }),
        departmentId: params.targetId,
        departmentName: params.targetName,
        severity: params.severity,
        title: params.title,
        body: params.body,
        hazards: [params.hazardType],
        pushDispatched: sent,
        sirenTriggered: sirenWillSound,
      };

      setAlertLog((prev) => [logItem, ...prev].slice(0, MAX_LOG_ENTRIES));
      setToastNotice({
        title: `Alarma Probada: ${params.title}`,
        body: `Registrada en este dispositivo para ${params.targetName} con severidad ${params.severity.toUpperCase()}${sirenWillSound ? ' y sirena activa' : ''}.`,
        severity: params.severity,
      });
      return true;
    },
    [prefs.pushEnabled, prefs.sirenEnabled, prefs.sirenTone, prefs.sirenVolume, pushPermission]
  );

  const handleToggleSiren = useCallback(async () => {
    if (sirenPlaying) {
      sirenAudio.stop();
    } else {
      await sirenAudio.unlockAudio();
      sirenAudio.start(prefs.sirenTone, prefs.sirenVolume, 20000);
    }
  }, [sirenPlaying, prefs.sirenTone, prefs.sirenVolume]);

  const resetSimCooldowns = useCallback((_scenario: SimulationScenario) => {
    simTracksRef.current = {};
  }, []);

  return {
    evaluatedLiveWeather,
    liveOrSimDepartments,
    departments,
    projectedCustomPoint,
    advanceWarnings,
    upcomingRiskByDept,
    staleAlertsBanner,
    sirenPlaying,
    sirenBlocked,
    pushPermission,
    alertLog,
    toastNotice,
    setToastNotice,
    clearAlertLog: () => setAlertLog([]),
    handleRequestPush,
    handleSendTestPush,
    handleDispatchAlarm,
    handleToggleSiren,
    resetSimCooldowns,
  };
}
