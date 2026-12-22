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
import {
  getBackgroundPushStatus,
  getCurrentPushSubscriptionPayload,
  subscribeBackgroundPush,
  syncBackgroundPushSubscription,
  unsubscribeBackgroundPush,
  type BackgroundPushStatus,
} from '../services/webPushClient';
import {
  appendAlertHistoryToCloud,
  clearAlertHistoryInCloud,
  countPushSubscriptionsInCloud,
  fetchAlertHistoryFromCloud,
  removePushSubscriptionFromCloud,
  savePushSubscriptionToCloud,
} from '../services/firestoreSyncService';
import type { ToastNotice } from '../services/weatherTypes';

export type { ToastNotice };

const ALERT_LOG_KEY = 'alertapy_alert_log_v1';
const MAX_LOG_ENTRIES = 50;

function loadCachedAlertLog(): AlertLogItem[] {
  try {
    const raw = localStorage.getItem(ALERT_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AlertLogItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as AlertLogItem).id === 'string' &&
          typeof (item as AlertLogItem).title === 'string' &&
          typeof (item as AlertLogItem).body === 'string' &&
          typeof (item as AlertLogItem).timestamp === 'string'
      )
      .slice(0, MAX_LOG_ENTRIES);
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
  updatePrefs: (next: UserAlertPreferences) => void,
  cloudUid?: string | null
) {
  const [sirenPlaying, setSirenPlaying] = useState<boolean>(false);
  const [sirenBlocked, setSirenBlocked] = useState<boolean>(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [backgroundPushStatus, setBackgroundPushStatus] =
    useState<BackgroundPushStatus>('unconfigured');
  const [cloudPushSubsCount, setCloudPushSubsCount] = useState<number>(0);
  const [alertLog, setAlertLog] = useState<AlertLogItem[]>(loadCachedAlertLog);
  const [toastNotice, setToastNotice] = useState<ToastNotice | null>(null);
  const [clockNow, setClockNow] = useState<number>(() => Date.now());

  const liveTracksRef = useRef<AlertTrackMap>(loadPersistedAlertTracks());
  const simTracksRef = useRef<AlertTrackMap>({});
  const lastManualSirenAtRef = useRef<number>(0);
  const monitoredDeptIdsRef = useRef<string[]>(prefs.monitoredDepartmentIds);

  useEffect(() => {
    monitoredDeptIdsRef.current = prefs.monitoredDepartmentIds;
  }, [prefs.monitoredDepartmentIds]);

  useEffect(() => {
    registerAlertServiceWorker();
    const unsubPlay = sirenAudio.subscribe(setSirenPlaying);
    const unsubBlock = sirenAudio.subscribeBlocked(setSirenBlocked);
    const clockTimer = window.setInterval(() => {
      setClockNow(Date.now());
    }, 60_000);

    const refreshBgStatus = () => {
      void getBackgroundPushStatus().then(setBackgroundPushStatus);
    };
    refreshBgStatus();

    const syncPermission = () => {
      const next = getNotificationPermissionState();
      setPushPermission((prev) => (prev === next ? prev : next));
      refreshBgStatus();
    };

    const onSwPushMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_SUBSCRIPTION_CHANGED') {
        void syncBackgroundPushSubscription(monitoredDeptIdsRef.current).then(refreshBgStatus);
      }
    };

    let permStatus: PermissionStatus | null = null;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'notifications' })
        .then((status) => {
          permStatus = status;
          syncPermission();
          status.onchange = syncPermission;
        })
        .catch(() => {
          // Permissions API not available on some browsers (e.g. older Safari)
        });
    }

    navigator.serviceWorker?.addEventListener('message', onSwPushMessage);
    document.addEventListener('visibilitychange', syncPermission);
    window.addEventListener('focus', syncPermission);

    return () => {
      unsubPlay();
      unsubBlock();
      window.clearInterval(clockTimer);
      navigator.serviceWorker?.removeEventListener('message', onSwPushMessage);
      document.removeEventListener('visibilitychange', syncPermission);
      window.removeEventListener('focus', syncPermission);
      if (permStatus) permStatus.onchange = null;
    };
  }, []);

  useEffect(() => {
    sirenAudio.setAudioEnabled(prefs.sirenEnabled);
  }, [prefs.sirenEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(ALERT_LOG_KEY, JSON.stringify(alertLog.slice(0, MAX_LOG_ENTRIES)));
    } catch {
      // Ignore storage quota errors
    }
  }, [alertLog]);

  useEffect(() => {
    if (!cloudUid) return;
    let cancelled = false;
    void fetchAlertHistoryFromCloud(cloudUid)
      .then((cloudItems) => {
        if (cancelled || cloudItems.length === 0) return;
        setAlertLog((prev) => {
          const seen = new Set(prev.map((i) => i.id));
          const merged = [...prev, ...cloudItems.filter((i) => !seen.has(i.id))];
          return merged.slice(0, MAX_LOG_ENTRIES);
        });
      })
      .catch(() => {
        // Ignore cloud sync errors so local alerts stay functional
      });
    void countPushSubscriptionsInCloud(cloudUid)
      .then((count) => {
        if (!cancelled) setCloudPushSubsCount(count);
      })
      .catch(() => {
        if (!cancelled) setCloudPushSubsCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [cloudUid]);

  useEffect(() => {
    if (!cloudUid || backgroundPushStatus !== 'subscribed') return;
    const timer = window.setTimeout(() => {
      void getCurrentPushSubscriptionPayload(prefs.monitoredDepartmentIds).then((payload) => {
        if (!payload) return;
        void savePushSubscriptionToCloud(cloudUid, payload).catch(() => {});
      });
      void syncBackgroundPushSubscription(prefs.monitoredDepartmentIds).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [cloudUid, backgroundPushStatus, prefs.monitoredDepartmentIds]);

  const appendAlertLogEntry = useCallback(
    (item: AlertLogItem) => {
      setAlertLog((prev) => [item, ...prev].slice(0, MAX_LOG_ENTRIES));
      if (cloudUid) {
        void appendAlertHistoryToCloud(cloudUid, item).catch(() => {
          // Local log remains intact if Firestore quota/network fails
        });
      }
    },
    [cloudUid]
  );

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
          return sirenAudio.start(tone, volume, durationMs);
        },
        onToast: setToastNotice,
        onAppendLog: appendAlertLogEntry,
        saveTracks: savePersistedAlertTracks,
      }
    );
  }, [liveOrSimDepartments, prefs, simulation, pushPermission, clockNow, appendAlertLogEntry]);

  const handleRequestPush = useCallback(async () => {
    await sirenAudio.unlockAudio();
    const currentPerm = getNotificationPermissionState();
    if (currentPerm !== pushPermission) {
      setPushPermission(currentPerm);
    }
    if (currentPerm === 'granted') {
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
        selectedDeptId,
        'normal'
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
    const currentPerm = getNotificationPermissionState();
    setPushPermission(currentPerm);
    const target =
      departments.find((d) => d.department.id === selectedDeptId) ?? departments[0];
    const deptId = target?.department.id ?? 'asuncion';
    const deptName = target ? target.department.name : 'Asunción';
    const title = `[PRUEBA] AlertaPy · ${deptName}`;
    const body =
      'Ráfagas de 82 km/h y riesgo estimado alto de electrocución por cables caídos en raudales. Aléjese de postes y agua acumulada (ANDE 160).';
    const sent =
      prefs.pushEnabled && currentPerm === 'granted'
        ? await sendBrowserPushNotification(title, body, 'alertapy-test', deptId, 'peligro')
        : false;
    setToastNotice({
      title: sent ? 'Aviso enviado al sistema' : 'Aviso en pantalla (notificaciones desactivadas o sin permiso)',
      body,
      severity: 'peligro',
    });
    appendAlertLogEntry({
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
    });
  }, [departments, prefs.pushEnabled, selectedDeptId, appendAlertLogEntry]);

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
      const currentPerm = getNotificationPermissionState();
      setPushPermission(currentPerm);
      let sent = false;
      if (prefs.pushEnabled && currentPerm === 'granted') {
        sent = await sendBrowserPushNotification(
          params.title,
          params.body,
          `alarm-dispatch-${Date.now()}`,
          params.targetId !== 'all' ? params.targetId : undefined,
          params.severity
        );
      }

      let sirenStarted = false;
      if (params.soundSiren && prefs.sirenEnabled) {
        lastManualSirenAtRef.current = Date.now();
        sirenStarted = await sirenAudio.start(prefs.sirenTone, prefs.sirenVolume, 25000, { force: true });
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
        sirenTriggered: sirenStarted,
      };

      appendAlertLogEntry(logItem);
      setToastNotice({
        title: `Alarma Probada: ${params.title}`,
        body: `Registrada en este dispositivo para ${params.targetName} con severidad ${params.severity.toUpperCase()}${sirenStarted ? ' y sirena activa' : ''}.`,
        severity: params.severity,
      });
      return true;
    },
    [prefs.pushEnabled, prefs.sirenEnabled, prefs.sirenTone, prefs.sirenVolume, appendAlertLogEntry]
  );

  const handleToggleSiren = useCallback(async () => {
    if (sirenPlaying) {
      sirenAudio.stop();
    } else {
      await sirenAudio.unlockAudio();
      await sirenAudio.start(prefs.sirenTone, prefs.sirenVolume, 20000, { force: true });
    }
  }, [sirenPlaying, prefs.sirenTone, prefs.sirenVolume]);

  const handleToggleBackgroundPush = useCallback(async () => {
    const previousPayload =
      backgroundPushStatus === 'subscribed'
        ? await getCurrentPushSubscriptionPayload(prefs.monitoredDepartmentIds)
        : null;
    const result =
      backgroundPushStatus === 'subscribed'
        ? await unsubscribeBackgroundPush()
        : await subscribeBackgroundPush(prefs.monitoredDepartmentIds);
    const refreshed = await getBackgroundPushStatus();
    setBackgroundPushStatus(refreshed);
    setPushPermission(getNotificationPermissionState());
    if (cloudUid) {
      if (result.status === 'subscribed') {
        const subPayload = await getCurrentPushSubscriptionPayload(prefs.monitoredDepartmentIds);
        if (subPayload) {
          await savePushSubscriptionToCloud(cloudUid, subPayload).catch(() => {});
        }
      } else if (previousPayload && result.ok) {
        await removePushSubscriptionFromCloud(cloudUid, previousPayload.endpoint).catch(() => {});
      }
      void countPushSubscriptionsInCloud(cloudUid)
        .then(setCloudPushSubsCount)
        .catch(() => {});
    }
    setToastNotice({
      title:
        result.status === 'subscribed'
          ? 'Web Push en segundo plano activo'
          : result.ok
          ? 'Web Push desactivado'
          : 'Aviso de Web Push',
      body: result.message,
      severity: result.ok ? 'normal' : 'precaucion',
    });
  }, [backgroundPushStatus, prefs.monitoredDepartmentIds, cloudUid]);

  const handleClearAlertLog = useCallback(() => {
    setAlertLog([]);
    if (cloudUid) {
      void clearAlertHistoryInCloud(cloudUid).catch(() => {});
    }
  }, [cloudUid]);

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
    backgroundPushStatus,
    cloudPushSubsCount: cloudUid ? cloudPushSubsCount : 0,
    alertLog,
    toastNotice,
    setToastNotice,
    clearAlertLog: handleClearAlertLog,
    handleRequestPush,
    handleSendTestPush,
    handleToggleBackgroundPush,
    handleDispatchAlarm,
    handleToggleSiren,
    resetSimCooldowns,
  };
}
