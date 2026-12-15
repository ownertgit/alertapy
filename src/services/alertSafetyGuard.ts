import { parseParaguayIsoToEpochMs } from '../lib/paraguayTime';

/**
 * Umbral de seguridad máximo para el despacho automático de alertas en tiempo real.
 * Si los datos meteorológicos tienen una antigüedad superior a 45 minutos (o provienen
 * de una caché sin conexión desactualizada), el despacho de alertas críticas (sirena,
 * notificaciones push y toasts sonoros) debe suspenderse para evitar falsas emergencias
 * de fenómenos que ya pasaron.
 */
export const MAX_ALERT_DISPATCH_AGE_MS = 45 * 60 * 1000; // 45 minutos

export interface StaleAlertGuardResult {
  shouldBlockDispatch: boolean;
  ageMinutes: number;
  pauseBannerMessage: string | null;
}

/**
 * Determina si una marca de tiempo en milisegundos se considera obsoleta
 * para el disparo automático de alertas al usuario.
 */
export function isWeatherDateStaleForAlerts(
  dataTimestampMs: number | null | undefined,
  now: number = Date.now()
): boolean {
  if (dataTimestampMs == null || Number.isNaN(dataTimestampMs)) {
    return true;
  }
  const ageMs = now - dataTimestampMs;
  return ageMs > MAX_ALERT_DISPATCH_AGE_MS || ageMs < -15 * 60 * 1000;
}

/**
 * Evalúa si el motor de alertas debe suspender el despacho automático.
 * Los simulacros manuales (`isSimulation: true`) nunca se bloquean por hora.
 */
export function evaluateStaleAlertGuard(options: {
  dataTimestampMs: number | null | undefined;
  now?: number;
  isSimulation?: boolean;
}): StaleAlertGuardResult {
  const { dataTimestampMs, now = Date.now(), isSimulation = false } = options;

  if (isSimulation) {
    return {
      shouldBlockDispatch: false,
      ageMinutes: 0,
      pauseBannerMessage: null,
    };
  }

  if (dataTimestampMs == null || Number.isNaN(dataTimestampMs)) {
    return {
      shouldBlockDispatch: true,
      ageMinutes: 999,
      pauseBannerMessage:
        'Alertas automáticas en pausa: sin hora de validez meteorológica verificada. Mostrando última telemetría disponible.',
    };
  }

  const ageMs = Math.max(0, now - dataTimestampMs);
  const ageMinutes = Math.round(ageMs / 60000);

  if (ageMs > MAX_ALERT_DISPATCH_AGE_MS) {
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
 * Calcula la antigüedad real en milisegundos a partir de la propiedad `current.time`
 * (en hora local paraguaya America/Asuncion) reportada por el modelo meteorológico.
 */
export function parsePayloadDataAgeMs(
  payloadTimeIso: string | null | undefined,
  now: number = Date.now()
): number | null {
  if (!payloadTimeIso) return null;
  const epoch = parseParaguayIsoToEpochMs(payloadTimeIso);
  if (epoch === null) return null;
  return Math.max(0, now - epoch);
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
  now: number = Date.now()
): SwFreshnessInspection {
  let isServedFromStaleCache = false;

  if (headers instanceof Headers) {
    isServedFromStaleCache = headers.get('x-alertapy-stale') === 'true';
  } else if (typeof headers === 'object' && headers !== null) {
    isServedFromStaleCache = headers['x-alertapy-stale'] === 'true';
  }

  const ageMs = parsePayloadDataAgeMs(payloadTimeIso, now);
  const dataAgeMinutes = ageMs !== null ? Math.round(ageMs / 60000) : null;

  let staleWarningText: string | null = null;
  if (isServedFromStaleCache) {
    staleWarningText = `Caché sin conexión: datos con ${
      dataAgeMinutes ?? 'más de 45'
    } min de antigüedad. Alertas automáticas suspendidas.`;
  } else if (dataAgeMinutes !== null && dataAgeMinutes > 45) {
    staleWarningText = `Datos con ${dataAgeMinutes} min de antigüedad. Alertas automáticas en pausa por seguridad.`;
  }

  return {
    isServedFromStaleCache,
    dataAgeMinutes,
    staleWarningText,
  };
}
