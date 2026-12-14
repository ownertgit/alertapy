import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  buildPersonalizedAlertMessage,
  getNotificationPermissionState,
  registerAlertServiceWorker,
  requestPushPermission,
  sendBrowserPushNotification,
  type AlertLogItem,
} from '../services/pushService';
import {
  evaluateAlertDispatch,
  loadPersistedAlertTracks,
  savePersistedAlertTracks,
  type AlertTrackMap,
} from '../services/alertDispatchState';

const ALERT_LOG_KEY = 'alertapy_alert_log_v1';
const MAX_LOG_ENTRIES = 50;

export interface ToastNotice {
  title: string;
  body: string;
  severity?: HazardSeverity;
}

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

  const liveTracksRef = useRef<AlertTrackMap>(loadPersistedAlertTracks());
  const simTracksRef = useRef<AlertTrackMap>({});
  const lastManualSirenAtRef = useRef<number>(0);

  useEffect(() => {
    registerAlertServiceWorker();
    const unsubPlay = sirenAudio.subscribe(setSirenPlaying);
    const unsubBlock = sirenAudio.subscribeBlocked(setSirenBlocked);
    return () => {
      unsubPlay();
      unsubBlock();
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

  useEffect(() => {
    if (liveOrSimDepartments.length === 0) return;

    const now = Date.now();
    const cooldownMs = simulation ? 3000 : 10 * 60 * 1000;
    const advanceCooldownMs = simulation ? 3000 : 45 * 60 * 1000;
    const isSimMode = Boolean(simulation);
    const tracks = isSimMode ? simTracksRef.current : liveTracksRef.current;
    let tracksChanged = false;
    let dispatchedImmediateToast = false;

    liveOrSimDepartments.forEach((deptWeather) => {
      const deptId = deptWeather.department.id;
      const msg = buildPersonalizedAlertMessage(deptWeather, prefs);
      const decision = evaluateAlertDispatch({
        severity: msg ? deptWeather.overallSeverity : 'normal',
        hazardTypes: msg ? msg.matchedHazardTypes : [],
        prevTrack: tracks[deptId],
        now,
        cooldownMs,
      });

      if (decision.nextTrack) {
        tracks[deptId] = decision.nextTrack;
        tracksChanged = true;
      } else if (tracks[deptId]) {
        delete tracks[deptId];
        tracksChanged = true;
      }

      if (msg && decision.shouldDispatch) {
        const timeLabel = new Date().toLocaleTimeString('es-PY', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          timeZone: 'America/Asuncion',
        });

        const canNotifySystem = prefs.pushEnabled && pushPermission === 'granted';
        const allowAutoSiren =
          !isSimMode &&
          !deptWeather.isSimulated &&
          msg.shouldSiren &&
          prefs.sirenEnabled &&
          prefs.autoSirenOnExtreme;

        const dispatchNotification = canNotifySystem
          ? sendBrowserPushNotification(msg.title, msg.body, `alertapy-${deptId}`, deptId)
          : Promise.resolve(false);

        dispatchNotification.then((sent) => {
          setAlertLog((prev) =>
            [
              {
                id: `${deptId}-${deptWeather.overallSeverity}-${now}`,
                timestamp: timeLabel,
                departmentId: deptId,
                departmentName: deptWeather.department.name,
                severity: deptWeather.overallSeverity,
                title: msg.title,
                body: msg.body,
                hazards: msg.matchedHazards,
                pushDispatched: sent,
                sirenTriggered: allowAutoSiren,
              },
              ...prev,
            ].slice(0, MAX_LOG_ENTRIES)
          );
        });

        dispatchedImmediateToast = true;
        setToastNotice({
          title: msg.title,
          body: msg.body,
          severity: deptWeather.overallSeverity,
        });

        if (allowAutoSiren && Date.now() - lastManualSirenAtRef.current > 1500) {
          sirenAudio.start(prefs.sirenTone, prefs.sirenVolume, 20000);
        }
      }

      const advKey = `adv:${deptId}`;
      const advWarning = findUpcomingDepartmentRisk(deptWeather, prefs, {
        minLeadHours: 2,
        requireMonitored: true,
      });
      const advDecision = evaluateAlertDispatch({
        severity: advWarning ? advWarning.severity : 'normal',
        hazardTypes: advWarning ? advWarning.matchedHazardTypes : [],
        prevTrack: tracks[advKey],
        now,
        cooldownMs: advanceCooldownMs,
      });

      if (advDecision.nextTrack) {
        tracks[advKey] = advDecision.nextTrack;
        tracksChanged = true;
      } else if (tracks[advKey]) {
        delete tracks[advKey];
        tracksChanged = true;
      }

      if (advWarning && advDecision.shouldDispatch) {
        const timeLabel = new Date().toLocaleTimeString('es-PY', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          timeZone: 'America/Asuncion',
        });

        const canNotifySystem = prefs.pushEnabled && pushPermission === 'granted';
        const dispatchAdvNotification = canNotifySystem
          ? sendBrowserPushNotification(
              advWarning.title,
              advWarning.body,
              `alertapy-adv-${deptId}`,
              deptId
            )
          : Promise.resolve(false);

        dispatchAdvNotification.then((sent) => {
          setAlertLog((prev) =>
            [
              {
                id: `${advKey}-${advWarning.severity}-${now}`,
                timestamp: timeLabel,
                departmentId: deptId,
                departmentName: deptWeather.department.name,
                severity: advWarning.severity,
                title: advWarning.title,
                body: advWarning.body,
                hazards: advWarning.matchedHazards,
                pushDispatched: sent,
                sirenTriggered: false,
              },
              ...prev,
            ].slice(0, MAX_LOG_ENTRIES)
          );
        });

        if (!dispatchedImmediateToast) {
          setToastNotice({
            title: advWarning.title,
            body: advWarning.body,
            severity: advWarning.severity,
          });
        }
      }
    });

    if (tracksChanged && !isSimMode) {
      savePersistedAlertTracks(tracks);
    }
  }, [liveOrSimDepartments, prefs, simulation, pushPermission]);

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
          timestamp: new Date().toLocaleTimeString('es-PY', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            timeZone: 'America/Asuncion',
          }),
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
        timestamp: new Date().toLocaleTimeString('es-PY', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          timeZone: 'America/Asuncion',
        }),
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
