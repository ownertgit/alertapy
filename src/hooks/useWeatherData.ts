import { useCallback, useEffect, useRef, useState } from 'react';
import { formatParaguayTime, PARAGUAY_TZ_LABEL } from '../lib/paraguayTime';
import {
  fetchCustomPointWeather,
  fetchParaguayLiveWeather,
  fetchRainViewerRadarStatus,
  type DepartmentWeather,
  type RainViewerData,
  type UserAlertPreferences,
} from '../services/weatherService';
import { getOpenMeteoCooldownMs, HttpStatusError } from '../services/openMeteoClient';
import { evaluateStaleAlertGuard } from '../services/alertSafetyGuard';
import { readWeatherCache, writeWeatherCache } from '../services/weatherCacheDb';
import {
  PointInspectorController,
  runIndependentRadarRefresh,
} from '../services/telemetryControllers';
import { fetchSharedRadarSnapshot } from '../services/firestoreSyncService';

const FRESH_CACHE_MS = 5 * 60 * 1000;
const POLL_INTERVAL_MS = 5 * 60 * 1000;
const RADAR_POLL_INTERVAL_MS = 5 * 60 * 1000;

function formatDataAge(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'menos de 1 min';
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `hace ${hours} h ${remMins} min` : `hace ${hours} h`;
}

export function useWeatherData(prefs: UserAlertPreferences) {
  const [rawWeather, setRawWeather] = useState<DepartmentWeather[]>([]);
  const [radarData, setRadarData] = useState<RainViewerData | null>(null);
  const [radarError, setRadarError] = useState<string | null>(null);
  const [radarLoading, setRadarLoading] = useState<boolean>(true);
  const [customPoint, setCustomPoint] = useState<DepartmentWeather | null>(null);
  const [loadingPoint, setLoadingPoint] = useState<boolean>(false);
  const [pointError, setPointError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('--:--');
  const [staleWarning, setStaleWarning] = useState<string | null>(null);

  const lastValidTimestampRef = useRef<number | null>(null);
  const lastFetchedAtRef = useRef<number>(0);
  const lastUpdatedLabelRef = useRef<string>('--:--');
  const staleDetailRef = useRef<string | null>(null);
  const prefsRef = useRef(prefs);
  const loadLiveTelemetryRef = useRef<(force?: boolean) => Promise<void>>(async () => {});
  const retryTimerRef = useRef<number | null>(null);
  const radarLastFetchedRef = useRef<number>(0);
  const radarInFlightRef = useRef<boolean>(false);
  const inspectorControllerRef = useRef<PointInspectorController | null>(null);

  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  useEffect(() => {
    const controller = new PointInspectorController({
      debounceMs: 200,
      fetchPoint: (lat, lon, nearestDept, signal) =>
        fetchCustomPointWeather(lat, lon, nearestDept, prefsRef.current, { signal }),
      callbacks: {
        onLoadingChange: setLoadingPoint,
        onSuccess: (pointWeather) => {
          setCustomPoint(pointWeather);
        },
        onError: setPointError,
      },
    });
    inspectorControllerRef.current = controller;
    return () => {
      controller.cancel();
      inspectorControllerRef.current = null;
    };
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const buildStaleMessage = useCallback((reason: string | null) => {
    const ts = lastValidTimestampRef.current;
    if (!ts) return null;
    const ageLabel = formatDataAge(ts);
    const timeLabel = lastUpdatedLabelRef.current;
    return reason
      ? `Datos de caché (${timeLabel} ${PARAGUAY_TZ_LABEL} · ${ageLabel}). ${reason}`
      : `Mostrando reporte guardado en caché (${timeLabel} ${PARAGUAY_TZ_LABEL} · ${ageLabel}).`;
  }, []);

  const loadRadarTelemetry = useCallback(async (force = false) => {
    if (document.hidden && !force) return;
    if (radarInFlightRef.current) return;

    radarInFlightRef.current = true;
    if (force || radarLastFetchedRef.current === 0) {
      setRadarLoading(true);
    }
    try {
      const outcome = await runIndependentRadarRefresh({
        force,
        isOnline: navigator.onLine,
        lastRadarFetchedAt: radarLastFetchedRef.current,
        freshMs: FRESH_CACHE_MS,
        fetchRadar: () => fetchRainViewerRadarStatus(),
      });
      if (outcome.status === 'fetched' && outcome.result) {
        if (outcome.result.ok) {
          radarLastFetchedRef.current = outcome.result.fetchedAt;
          setRadarData(outcome.result.data);
          setRadarError(null);
        } else {
          setRadarError(outcome.result.error);
        }
      }
    } catch {
      setRadarError('No se pudo consultar el servicio RainViewer.');
    } finally {
      radarInFlightRef.current = false;
      setRadarLoading(false);
    }
  }, []);

  const loadWeatherTelemetry = useCallback(
    async (force = false) => {
      if (document.hidden && !force) return;

      if (!force && lastFetchedAtRef.current > 0) {
        const fetchAge = Date.now() - lastFetchedAtRef.current;
        if (fetchAge < FRESH_CACHE_MS) {
          setLoading(false);
          return;
        }
      }

      if (!navigator.onLine) {
        if (lastValidTimestampRef.current) {
          staleDetailRef.current = 'Sin conexión a internet.';
          setStaleWarning(buildStaleMessage(staleDetailRef.current));
        }
        setLoading(false);
        return;
      }

      const cooldownMs = getOpenMeteoCooldownMs();
      if (cooldownMs > 0) {
        const secs = Math.max(1, Math.ceil(cooldownMs / 1000));
        if (lastValidTimestampRef.current) {
          staleDetailRef.current = `Límite temporal de Open-Meteo (429); próximo intento en ${secs}s.`;
          setStaleWarning(buildStaleMessage(staleDetailRef.current));
        } else {
          setErrorMsg(
            `Límite temporal de consultas de Open-Meteo (HTTP 429). Reintentaremos automáticamente en ${secs}s.`
          );
        }
        clearRetryTimer();
        retryTimerRef.current = window.setTimeout(() => {
          void loadLiveTelemetryRef.current(true);
        }, cooldownMs + 1000);
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      try {
        const weatherList = await fetchParaguayLiveWeather(prefsRef.current);
        clearRetryTimer();
        const now = Date.now();
        const payloadTimestampMs =
          weatherList.reduce<number | null>(
            (minTs, dw) =>
              typeof dw.dataTimestampMs === 'number' && Number.isFinite(dw.dataTimestampMs)
                ? minTs === null
                  ? dw.dataTimestampMs
                  : Math.min(minTs, dw.dataTimestampMs)
                : minTs,
            null
          ) ?? now;
        const isSwStale = weatherList.some((dw) => Boolean(dw.isServedFromStaleCache));
        const updatedLabel = formatParaguayTime(payloadTimestampMs);

        setRawWeather(weatherList);
        setLastUpdated(updatedLabel);
        lastUpdatedLabelRef.current = updatedLabel;
        lastValidTimestampRef.current = payloadTimestampMs;
        lastFetchedAtRef.current = isSwStale ? 0 : now;

        const freshness = evaluateStaleAlertGuard({
          dataTimestampMs: payloadTimestampMs,
          now,
          isSimulation: false,
          isServedFromStaleCache: isSwStale,
        });

        if (isSwStale) {
          staleDetailRef.current = 'Respuesta servida desde caché sin conexión del Service Worker.';
          setStaleWarning(buildStaleMessage(staleDetailRef.current));
        } else if (freshness.shouldBlockDispatch) {
          staleDetailRef.current = 'La corrida recibida supera el límite de frescura operativa.';
          setStaleWarning(buildStaleMessage(staleDetailRef.current));
        } else {
          staleDetailRef.current = null;
          setStaleWarning(null);
        }

        if (!isSwStale) {
          const cacheRes = await writeWeatherCache({
            weather: weatherList,
            updatedAt: updatedLabel,
            timestamp: payloadTimestampMs,
          });
          if (cacheRes.quotaExceeded) {
            setStaleWarning(
              cacheRes.ok
                ? 'Espacio de almacenamiento limitado: se guardó una versión compacta en IndexedDB.'
                : 'Espacio de almacenamiento lleno: no se pudo guardar el pronóstico sin conexión.'
            );
          }
        }
      } catch (err) {
        const is429 = err instanceof HttpStatusError && err.status === 429;
        const msg = err instanceof Error ? err.message : 'Error al conectar con Open-Meteo';

        if (is429) {
          const waitMs = err.retryAfterMs ?? 60_000;
          const secs = Math.max(1, Math.ceil(waitMs / 1000));
          clearRetryTimer();
          retryTimerRef.current = window.setTimeout(() => {
            void loadLiveTelemetryRef.current(true);
          }, waitMs + 1000);

          if (lastValidTimestampRef.current) {
            staleDetailRef.current = `Límite temporal Open-Meteo (429); reintento en ${secs}s.`;
            setStaleWarning(buildStaleMessage(staleDetailRef.current));
          } else {
            setErrorMsg(
              `Límite temporal de consultas de Open-Meteo alcanzado (HTTP 429). Reintentando automáticamente en ${secs}s.`
            );
          }
        } else if (lastValidTimestampRef.current) {
          staleDetailRef.current = `Error al actualizar: ${msg}`;
          setStaleWarning(buildStaleMessage(staleDetailRef.current));
        } else {
          setErrorMsg(`No se pudo conectar con el servicio meteorológico: ${msg}`);
        }
      } finally {
        setLoading(false);
      }
    },
    [buildStaleMessage, clearRetryTimer]
  );

  const loadLiveTelemetry = useCallback(
    async (force = false) => {
      // Radar y Open-Meteo corren de forma independiente (P1-1)
      await Promise.allSettled([loadWeatherTelemetry(force), loadRadarTelemetry(force)]);
    },
    [loadWeatherTelemetry, loadRadarTelemetry]
  );

  useEffect(() => {
    loadLiveTelemetryRef.current = loadLiveTelemetry;
  }, [loadLiveTelemetry]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [cached, sharedRadar] = await Promise.all([
        readWeatherCache(),
        fetchSharedRadarSnapshot(),
      ]);
      if (cancelled) return;
      if (sharedRadar && sharedRadar.fresh) {
        radarLastFetchedRef.current = sharedRadar.updatedAtMs;
        setRadarData(sharedRadar.data);
        setRadarError(null);
        setRadarLoading(false);
      }
      if (cached) {
        const cachedDataTs =
          cached.weather.reduce<number | null>(
            (minTs, dw) =>
              typeof dw.dataTimestampMs === 'number' && Number.isFinite(dw.dataTimestampMs)
                ? minTs === null
                  ? dw.dataTimestampMs
                  : Math.min(minTs, dw.dataTimestampMs)
                : minTs,
            null
          ) ?? cached.timestamp;
        const cachedLabel = formatParaguayTime(cachedDataTs);
        lastValidTimestampRef.current = cachedDataTs;
        lastFetchedAtRef.current = cached.timestamp;
        lastUpdatedLabelRef.current = cachedLabel;
        setRawWeather(cached.weather);
        setLastUpdated(cachedLabel);
        setLoading(false);
        const age = Date.now() - cachedDataTs;
        if (age >= FRESH_CACHE_MS) {
          staleDetailRef.current = 'Actualizando en segundo plano.';
          setStaleWarning(buildStaleMessage(staleDetailRef.current));
        }
      }
      await loadLiveTelemetry(false);
    })();

    const pollInterval = window.setInterval(() => {
      if (!document.hidden) {
        void loadWeatherTelemetry(false);
      }
    }, POLL_INTERVAL_MS);

    const radarInterval = window.setInterval(() => {
      if (!document.hidden) {
        void loadRadarTelemetry(false);
      }
    }, RADAR_POLL_INTERVAL_MS);

    const ageTicker = window.setInterval(() => {
      if (staleDetailRef.current && lastValidTimestampRef.current) {
        setStaleWarning(buildStaleMessage(staleDetailRef.current));
      }
    }, 60_000);

    const handleResume = () => {
      if (!document.hidden && navigator.onLine) {
        void loadWeatherTelemetry(false);
        void loadRadarTelemetry(false);
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleResume);

    return () => {
      cancelled = true;
      window.clearInterval(pollInterval);
      window.clearInterval(radarInterval);
      window.clearInterval(ageTicker);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleResume);
      clearRetryTimer();
    };
  }, [buildStaleMessage, loadLiveTelemetry, loadWeatherTelemetry, loadRadarTelemetry, clearRetryTimer]);

  const inspectPoint = useCallback(
    async (lat: number, lon: number): Promise<string | null> => {
      if (rawWeather.length === 0 || !inspectorControllerRef.current) return null;
      const depts = rawWeather.map((dw) => dw.department);
      return inspectorControllerRef.current.inspect(lat, lon, depts);
    },
    [rawWeather]
  );

  const clearCustomPoint = useCallback(() => {
    inspectorControllerRef.current?.cancel();
    setCustomPoint(null);
    setPointError(null);
  }, []);

  const clearPointError = useCallback(() => {
    setPointError(null);
  }, []);

  const retryRadar = useCallback(async () => {
    await loadRadarTelemetry(true);
  }, [loadRadarTelemetry]);

  return {
    rawWeather,
    radarData,
    radarError,
    radarLoading,
    retryRadar,
    customPoint,
    loadingPoint,
    pointError,
    clearPointError,
    loading,
    errorMsg,
    lastUpdated,
    staleWarning,
    loadLiveTelemetry,
    inspectPoint,
    clearCustomPoint,
  };
}
