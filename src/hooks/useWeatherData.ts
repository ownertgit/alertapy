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

const FRESH_CACHE_MS = 5 * 60 * 1000;
const POLL_INTERVAL_MS = 5 * 60 * 1000;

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
  const pointReqSeqRef = useRef<number>(0);
  const retryTimerRef = useRef<number | null>(null);
  const radarLastFetchedRef = useRef<number>(0);

  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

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

  const loadLiveTelemetry = useCallback(
    async (force = false) => {
      if (document.hidden && !force) return;

      // Skip automatic Open-Meteo fetch if last fetch is still fresh (< 5 min),
      // while refreshing RainViewer radar frames if stale or not yet populated
      if (!force && lastFetchedAtRef.current > 0) {
        const fetchAge = Date.now() - lastFetchedAtRef.current;
        if (fetchAge < FRESH_CACHE_MS) {
          setLoading(false);
          if (Date.now() - radarLastFetchedRef.current >= FRESH_CACHE_MS) {
            setRadarLoading(true);
            fetchRainViewerRadarStatus()
              .then((res) => {
                if (res.ok) {
                  radarLastFetchedRef.current = res.fetchedAt;
                  setRadarData(res.data);
                  setRadarError(null);
                } else {
                  setRadarError(res.error);
                }
              })
              .finally(() => setRadarLoading(false));
          }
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
      setRadarLoading(true);
      setErrorMsg(null);
      try {
        const results = await Promise.allSettled([
          fetchParaguayLiveWeather(prefsRef.current),
          fetchRainViewerRadarStatus(),
        ]);

        const weatherResult = results[0];
        const radarResult = results[1];

        if (weatherResult.status === 'fulfilled') {
          clearRetryTimer();
          const weatherList = weatherResult.value;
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
        } else {
          const err = weatherResult.reason;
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
        }

        if (radarResult.status === 'fulfilled') {
          if (radarResult.value.ok) {
            radarLastFetchedRef.current = radarResult.value.fetchedAt;
            setRadarData(radarResult.value.data);
            setRadarError(null);
          } else {
            setRadarError(radarResult.value.error);
          }
        } else {
          setRadarError('No se pudo consultar el servicio RainViewer.');
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'No se pudo conectar con el servicio meteorológico.'
        );
      } finally {
        setLoading(false);
        setRadarLoading(false);
      }
    },
    [buildStaleMessage, clearRetryTimer]
  );

  useEffect(() => {
    loadLiveTelemetryRef.current = loadLiveTelemetry;
  }, [loadLiveTelemetry]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cached = await readWeatherCache();
      if (cancelled) return;
      if (cached) {
        const cachedDataTs = cached.weather[0]?.dataTimestampMs ?? cached.timestamp;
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
        loadLiveTelemetry(false);
      }
    }, POLL_INTERVAL_MS);

    const ageTicker = window.setInterval(() => {
      if (staleDetailRef.current && lastValidTimestampRef.current) {
        setStaleWarning(buildStaleMessage(staleDetailRef.current));
      }
    }, 60_000);

    const handleResume = () => {
      if (!document.hidden && navigator.onLine) {
        void loadLiveTelemetry(false);
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleResume);

    return () => {
      cancelled = true;
      window.clearInterval(pollInterval);
      window.clearInterval(ageTicker);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleResume);
      clearRetryTimer();
    };
  }, [buildStaleMessage, loadLiveTelemetry, clearRetryTimer]);

  const inspectPoint = useCallback(
    async (lat: number, lon: number): Promise<string | null> => {
      if (rawWeather.length === 0) return null;
      const reqId = ++pointReqSeqRef.current;
      let nearest = rawWeather[0].department;
      let minDist = Infinity;
      for (const dw of rawWeather) {
        const dist = Math.hypot(dw.department.lat - lat, dw.department.lon - lon);
        if (dist < minDist) {
          minDist = dist;
          nearest = dw.department;
        }
      }
      setLoadingPoint(true);
      try {
        const ptWeather = await fetchCustomPointWeather(lat, lon, nearest, prefsRef.current);
        if (pointReqSeqRef.current === reqId) {
          setCustomPoint(ptWeather);
        }
      } catch {
        if (pointReqSeqRef.current === reqId) {
          setCustomPoint(null);
        }
      } finally {
        if (pointReqSeqRef.current === reqId) {
          setLoadingPoint(false);
        }
      }
      return nearest.id;
    },
    [rawWeather]
  );

  const clearCustomPoint = useCallback(() => {
    pointReqSeqRef.current += 1;
    setCustomPoint(null);
  }, []);

  const retryRadar = useCallback(async () => {
    setRadarLoading(true);
    setRadarError(null);
    const res = await fetchRainViewerRadarStatus();
    if (res.ok) {
      radarLastFetchedRef.current = res.fetchedAt;
      setRadarData(res.data);
      setRadarError(null);
    } else {
      setRadarError(res.error);
    }
    setRadarLoading(false);
  }, []);

  return {
    rawWeather,
    radarData,
    radarError,
    radarLoading,
    retryRadar,
    customPoint,
    loadingPoint,
    loading,
    errorMsg,
    lastUpdated,
    staleWarning,
    loadLiveTelemetry,
    inspectPoint,
    clearCustomPoint,
  };
}
