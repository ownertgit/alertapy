import { formatParaguayTime } from '../lib/paraguayTime';
import { findUpcomingDepartmentRisk } from './advanceAlerts';
import type { AlertTrackMap } from './alertDispatchState';
import { decideDispatch, evaluateStaleAlertGuard } from './alertSafetyGuard';
import { buildPersonalizedAlertMessage, type AlertLogItem } from './pushService';
import type { DepartmentWeather, ToastNotice, UserAlertPreferences } from './weatherTypes';

export interface AlertEngineCycleInput {
  departments: DepartmentWeather[];
  prefs: UserAlertPreferences;
  isSimMode: boolean;
  tracks: AlertTrackMap;
  pushPermission: NotificationPermission | 'unsupported';
  now: number;
  lastManualSirenAt: number;
}

export interface AlertEngineCycleEffects {
  sendPush: (
    title: string,
    body: string,
    tag: string,
    departmentId?: string,
    severity?: DepartmentWeather['overallSeverity']
  ) => Promise<boolean>;
  startSiren: (
    tone: UserAlertPreferences['sirenTone'],
    volume: number,
    durationMs: number
  ) => boolean | Promise<boolean> | void;
  onToast: (notice: ToastNotice) => void;
  onAppendLog: (item: AlertLogItem) => void;
  saveTracks: (tracks: AlertTrackMap) => void;
}

export interface AlertEngineCycleResult {
  tracksChanged: boolean;
  isSuspendedDueToStale: boolean;
  pauseBannerMessage: string | null;
}

/**
 * Calcula el mensaje de pausa de alertas automáticas si los datos meteorológicos
 * en vivo están obsoletos (>45 min), sin hora válida o marcados como caché vieja.
 */
export function getStaleAlertsBannerMessage(
  departments: DepartmentWeather[],
  prefs: UserAlertPreferences,
  isSimulation: boolean,
  now: number = Date.now()
): string | null {
  if (isSimulation || departments.length === 0) return null;

  const monitoredSet = new Set(prefs.monitoredDepartmentIds);
  const candidates = departments.filter((dw) => monitoredSet.has(dw.department.id));
  const pool = candidates.length > 0 ? candidates : departments;

  for (const dw of pool) {
    const guard = evaluateStaleAlertGuard({
      dataTimestampMs: dw.dataTimestampMs,
      now,
      isSimulation: Boolean(dw.isSimulated),
      isServedFromStaleCache: Boolean(dw.isServedFromStaleCache),
    });
    if (guard.shouldBlockDispatch && guard.pauseBannerMessage) {
      return guard.pauseBannerMessage;
    }
  }

  return null;
}

/**
 * Ejecuta un ciclo de evaluación y despacho activo de alertas (inmediatas y anticipadas)
 * aplicando la guarda de frescura `decideDispatch` antes de disparar toast, push o sirena.
 */
export async function processAlertEngineCycle(
  input: AlertEngineCycleInput,
  effects: AlertEngineCycleEffects
): Promise<AlertEngineCycleResult> {
  const { departments, prefs, isSimMode, tracks, pushPermission, now, lastManualSirenAt } = input;
  if (departments.length === 0) {
    return { tracksChanged: false, isSuspendedDueToStale: false, pauseBannerMessage: null };
  }

  const cooldownMs = isSimMode ? 3000 : 10 * 60 * 1000;
  const advanceCooldownMs = isSimMode ? 3000 : 45 * 60 * 1000;
  const pushPermissionGranted = pushPermission === 'granted';

  let tracksChanged = false;
  let dispatchedImmediateToast = false;
  let firstPauseBanner: string | null = null;
  let anySuspended = false;

  const pendingPromises: Promise<void>[] = [];

  for (const deptWeather of departments) {
    const deptId = deptWeather.department.id;
    const isRowSimulated = isSimMode || Boolean(deptWeather.isSimulated);
    const msg = buildPersonalizedAlertMessage(deptWeather, prefs);

    const decision = decideDispatch({
      severity: msg ? deptWeather.overallSeverity : 'normal',
      hazardTypes: msg ? msg.matchedHazardTypes : [],
      dataTimestampMs: deptWeather.dataTimestampMs,
      isSimulation: isRowSimulated,
      isStale: Boolean(deptWeather.isServedFromStaleCache),
      prevTrack: tracks[deptId],
      now,
      cooldownMs,
      sirenEnabled: prefs.sirenEnabled,
      autoSirenOnExtreme: prefs.autoSirenOnExtreme,
      pushEnabled: prefs.pushEnabled,
      pushPermissionGranted,
      shouldSiren: Boolean(msg?.shouldSiren),
    });

    if (decision.isSuspendedDueToStale) {
      anySuspended = true;
      if (!firstPauseBanner && decision.pauseBannerMessage) {
        firstPauseBanner = decision.pauseBannerMessage;
      }
    }

    if (!decision.isSuspendedDueToStale) {
      if (decision.nextTrack) {
        if (tracks[deptId] !== decision.nextTrack) {
          tracks[deptId] = decision.nextTrack;
          tracksChanged = true;
        }
      } else if (tracks[deptId]) {
        delete tracks[deptId];
        tracksChanged = true;
      }
    }

    if (msg && decision.shouldDispatchToast) {
      const timeLabel = formatParaguayTime(now, { includeSeconds: true });

      const dispatchNotification = decision.shouldDispatchPush
        ? effects.sendPush(msg.title, msg.body, `alertapy-${deptId}`, deptId, deptWeather.overallSeverity)
        : Promise.resolve(false);

      const shouldTrySiren =
        decision.shouldDispatchSiren && now - lastManualSirenAt > 1500;

      const sirenOutcome: Promise<boolean> = shouldTrySiren
        ? Promise.resolve(effects.startSiren(prefs.sirenTone, prefs.sirenVolume, 20000)).then(
            (res) => (typeof res === 'boolean' ? res : true),
            () => false
          )
        : Promise.resolve(false);

      pendingPromises.push(
        Promise.all([dispatchNotification, sirenOutcome]).then(([sent, sirenActuallyStarted]) => {
          effects.onAppendLog({
            id: `${deptId}-${deptWeather.overallSeverity}-${now}`,
            timestamp: timeLabel,
            departmentId: deptId,
            departmentName: deptWeather.department.name,
            severity: deptWeather.overallSeverity,
            title: msg.title,
            body: msg.body,
            hazards: msg.matchedHazards,
            pushDispatched: sent,
            sirenTriggered: sirenActuallyStarted,
          });
        })
      );

      dispatchedImmediateToast = true;
      effects.onToast({
        title: msg.title,
        body: msg.body,
        severity: deptWeather.overallSeverity,
      });
    }

    const advKey = `adv:${deptId}`;
    const advWarning = findUpcomingDepartmentRisk(deptWeather, prefs, {
      minLeadHours: 2,
      requireMonitored: true,
    });

    const advDecision = decideDispatch({
      severity: advWarning ? advWarning.severity : 'normal',
      hazardTypes: advWarning ? advWarning.matchedHazardTypes : [],
      dataTimestampMs: deptWeather.dataTimestampMs,
      isSimulation: isRowSimulated,
      isStale: Boolean(deptWeather.isServedFromStaleCache),
      prevTrack: tracks[advKey],
      now,
      cooldownMs: advanceCooldownMs,
      sirenEnabled: false,
      autoSirenOnExtreme: false,
      pushEnabled: prefs.pushEnabled,
      pushPermissionGranted,
      shouldSiren: false,
    });

    if (advDecision.isSuspendedDueToStale) {
      anySuspended = true;
      if (!firstPauseBanner && advDecision.pauseBannerMessage) {
        firstPauseBanner = advDecision.pauseBannerMessage;
      }
    }

    if (!advDecision.isSuspendedDueToStale) {
      if (advDecision.nextTrack) {
        if (tracks[advKey] !== advDecision.nextTrack) {
          tracks[advKey] = advDecision.nextTrack;
          tracksChanged = true;
        }
      } else if (tracks[advKey]) {
        delete tracks[advKey];
        tracksChanged = true;
      }
    }

    if (advWarning && advDecision.shouldDispatchToast) {
      const timeLabel = formatParaguayTime(now, { includeSeconds: true });
      const dispatchAdvNotification = advDecision.shouldDispatchPush
        ? effects.sendPush(
            advWarning.title,
            advWarning.body,
            `alertapy-adv-${deptId}`,
            deptId,
            advWarning.severity
          )
        : Promise.resolve(false);

      pendingPromises.push(
        dispatchAdvNotification.then((sent) => {
          effects.onAppendLog({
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
          });
        })
      );

      if (!dispatchedImmediateToast) {
        effects.onToast({
          title: advWarning.title,
          body: advWarning.body,
          severity: advWarning.severity,
        });
      }
    }
  }

  if (tracksChanged && !isSimMode) {
    effects.saveTracks(tracks);
  }

  await Promise.all(pendingPromises);

  return {
    tracksChanged,
    isSuspendedDueToStale: anySuspended,
    pauseBannerMessage: firstPauseBanner,
  };
}
