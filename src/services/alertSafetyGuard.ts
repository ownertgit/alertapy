import { parseIsoWithUtcOffsetToEpochMs } from '../lib/paraguayTime';
import type { HazardSeverity } from '../lib/severity';
import type { HazardType } from './weatherTypes';
import { evaluateAlertDispatch, type DeptAlertTrack } from './alertDispatchState';

/**
 * Umbral de seguridad máximo para el despacho automático de alertas en tiempo real.
 * Si los datos meteorológicos tienen una antigüedad superior a 45 minutos (o provienen
 * de una caché sin conexión desactualizada), el despacho de alertas críticas (sirena,
 * notificaciones push y toasts sonoros) debe suspenderse para evitar falsas emergencias
 * de fenómenos que ya pasaron.
 */
export const MAX_ALERT_DISPATCH_AGE_MS = 45 * 60 * 1000; // 45 minutos
export const MAX_FUTURE_DRIFT_MS = 15 * 60 * 1000; // 15 minutos máximo de adelanto de reloj tolerado

export interface StaleAlertGuardResult {
  shouldBlockDispatch: boolean;
  ageMinutes: number;
  pauseBannerMessage: string | null;
}

/**
 * Evalúa si el motor de alertas debe suspender el despacho automático.
 * Aplica una regla única tanto para datos antiguos (>45 min), sin fecha válida,
 * caché marcada como obsoleta o fechas futuras inconsistentes (>15 min).
 * Los simulacros manuales (`isSimulation: true`) nunca se bloquean por hora.
 */
export function evaluateStaleAlertGuard(options: {
  dataTimestampMs: number | null | undefined;
  now?: number;
  isSimulation?: boolean;
  isServedFromStaleCache?: boolean;
}): StaleAlertGuardResult {
  const {
    dataTimestampMs,
    now = Date.now(),
    isSimulation = false,
    isServedFromStaleCache = false,
  } = options;

  if (isSimulation) {
    return {
      shouldBlockDispatch: false,
      ageMinutes: 0,
      pauseBannerMessage: null,
    };
  }

  if (dataTimestampMs == null || !Number.isFinite(dataTimestampMs)) {
    return {
      shouldBlockDispatch: true,
      ageMinutes: 999,
      pauseBannerMessage:
        'Alertas automáticas en pausa: sin hora de validez meteorológica verificada. Mostrando última telemetría disponible.',
    };
  }

  const rawAgeMs = now - dataTimestampMs;
  const ageMinutes = Math.max(0, Math.round(rawAgeMs / 60000));

  if (rawAgeMs < -MAX_FUTURE_DRIFT_MS) {
    return {
      shouldBlockDispatch: true,
      ageMinutes: 0,
      pauseBannerMessage:
        'Alertas automáticas en pausa: hora de validez meteorológica inconsistente (fecha futura). Mostrando última telemetría disponible.',
    };
  }

  if (isServedFromStaleCache) {
    return {
      shouldBlockDispatch: true,
      ageMinutes,
      pauseBannerMessage: `Alertas automáticas en pausa: caché sin conexión con ${ageMinutes} min de antigüedad. Mostrando última telemetría disponible.`,
    };
  }

  if (rawAgeMs > MAX_ALERT_DISPATCH_AGE_MS) {
    return {
      shouldBlockDispatch: true,
      ageMinutes,
      pauseBannerMessage: `Alertas automáticas en pausa: los datos meteorológicos tienen ${ageMinutes} min de antigüedad (máx. 45 min permitidos). Mostrando última telemetría disponible.`,
    };
  }

  return {
    shouldBlockDispatch: false,
    ageMinutes,
    pauseBannerMessage: null,
  };
}

/**
 * Determina si una marca de tiempo en milisegundos se considera obsoleta o inválida
 * para el disparo automático de alertas al usuario (regla única unificada).
 */
export function isWeatherDateStaleForAlerts(
  dataTimestampMs: number | null | undefined,
  now: number = Date.now()
): boolean {
  return evaluateStaleAlertGuard({ dataTimestampMs, now, isSimulation: false }).shouldBlockDispatch;
}

/**
 * Calcula la antigüedad real en milisegundos a partir de la propiedad `current.time`
 * (en hora local paraguaya America/Asuncion) reportada por el modelo meteorológico.
 * Conserva signo negativo si excede el desfase futuro permitido para poder detectarlo.
 */
export function parsePayloadDataAgeMs(
  payloadTimeIso: string | null | undefined,
  now: number = Date.now(),
  utcOffsetSeconds?: number | null
): number | null {
  if (!payloadTimeIso) return null;
  const epoch = parseIsoWithUtcOffsetToEpochMs(payloadTimeIso, utcOffsetSeconds);
  if (epoch === null) return null;
  const rawAge = now - epoch;
  if (rawAge < -MAX_FUTURE_DRIFT_MS) {
    return rawAge;
  }
  return Math.max(0, rawAge);
}

export interface SwFreshnessInspection {
  isServedFromStaleCache: boolean;
  dataAgeMinutes: number | null;
  staleWarningText: string | null;
}

/**
 * Inspecciona las cabeceras de respuesta HTTP (detectando si el Service Worker
 * sirvió un fallback de caché con 'x-alertapy-stale') y calcula la edad real de los datos.
 */
export function inspectServiceWorkerResponseFreshness(
  headers: Headers | Record<string, string | undefined>,
  payloadTimeIso: string | null | undefined,
  now: number = Date.now(),
  utcOffsetSeconds?: number | null
): SwFreshnessInspection {
  let isServedFromStaleCache = false;

  if (headers instanceof Headers) {
    isServedFromStaleCache = headers.get('x-alertapy-stale') === 'true';
  } else if (typeof headers === 'object' && headers !== null) {
    isServedFromStaleCache = headers['x-alertapy-stale'] === 'true';
  }

  const ageMs = parsePayloadDataAgeMs(payloadTimeIso, now, utcOffsetSeconds);
  const dataAgeMinutes = ageMs !== null ? Math.max(0, Math.round(ageMs / 60000)) : null;

  let staleWarningText: string | null = null;
  if (isServedFromStaleCache) {
    staleWarningText = `Caché sin conexión: datos con ${
      dataAgeMinutes ?? 'más de 45'
    } min de antigüedad. Alertas automáticas suspendidas.`;
  } else if (ageMs !== null && ageMs < -MAX_FUTURE_DRIFT_MS) {
    staleWarningText = 'Hora de datos meteorológicos inconsistente (fecha futura). Alertas automáticas en pausa.';
  } else if (dataAgeMinutes !== null && dataAgeMinutes > 45) {
    staleWarningText = `Datos con ${dataAgeMinutes} min de antigüedad. Alertas automáticas en pausa por seguridad.`;
  }

  return {
    isServedFromStaleCache,
    dataAgeMinutes,
    staleWarningText,
  };
}

export interface DispatchDecisionInput {
  severity: HazardSeverity;
  hazardTypes: HazardType[];
  dataTimestampMs: number | null | undefined;
  isSimulation?: boolean;
  isStale?: boolean;
  prevTrack: DeptAlertTrack | undefined;
  now: number;
  cooldownMs: number;
  sirenEnabled: boolean;
  autoSirenOnExtreme: boolean;
  pushEnabled: boolean;
  pushPermissionGranted: boolean;
  shouldSiren: boolean;
}

export interface DispatchDecisionResult {
  shouldDispatchToast: boolean;
  shouldDispatchPush: boolean;
  shouldDispatchSiren: boolean;
  isSuspendedDueToStale: boolean;
  pauseBannerMessage: string | null;
  nextTrack: DeptAlertTrack | null;
}

/**
 * Función pura de decisión de despacho activo de alertas (toast, push y sirena).
 * Combina la guarda de antigüedad/caché obsoleta con el motor antioscilación y cooldown.
 * Si el dato supera 45 min o proviene de caché obsoleta (y no es simulacro),
 * bloquea el despacho activo sin crear un cooldown fantasma.
 */
export function decideDispatch(params: DispatchDecisionInput): DispatchDecisionResult {
  const staleGuard = evaluateStaleAlertGuard({
    dataTimestampMs: params.dataTimestampMs,
    now: params.now,
    isSimulation: params.isSimulation,
    isServedFromStaleCache: params.isStale,
  });

  if (staleGuard.shouldBlockDispatch && !params.isSimulation) {
    return {
      shouldDispatchToast: false,
      shouldDispatchPush: false,
      shouldDispatchSiren: false,
      isSuspendedDueToStale: true,
      pauseBannerMessage: staleGuard.pauseBannerMessage,
      nextTrack: params.prevTrack ?? null,
    };
  }

  const baseDecision = evaluateAlertDispatch({
    severity: params.severity,
    hazardTypes: params.hazardTypes,
    prevTrack: params.prevTrack,
    now: params.now,
    cooldownMs: params.cooldownMs,
  });

  if (!baseDecision.shouldDispatch) {
    return {
      shouldDispatchToast: false,
      shouldDispatchPush: false,
      shouldDispatchSiren: false,
      isSuspendedDueToStale: false,
      pauseBannerMessage: null,
      nextTrack: baseDecision.nextTrack,
    };
  }

  return {
    shouldDispatchToast: true,
    shouldDispatchPush: params.pushEnabled && params.pushPermissionGranted,
    shouldDispatchSiren:
      !params.isSimulation &&
      params.shouldSiren &&
      params.sirenEnabled &&
      params.autoSirenOnExtreme,
    isSuspendedDueToStale: false,
    pauseBannerMessage: null,
    nextTrack: baseDecision.nextTrack,
  };
}


