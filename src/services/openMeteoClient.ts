import { PARAGUAY_DEPARTMENTS, type ParaguayDepartment } from '../data/paraguayRegions';
import type {
  DepartmentWeather,
  RainViewerData,
  RainViewerFetchResult,
  UserAlertPreferences,
} from './weatherTypes';
import { evaluateDepartmentHazards } from './hazardEvaluator';
import { parseOpenMeteoItem } from './openMeteoParser';
import { validateOpenMeteoResponse } from './openMeteoValidator';
import { readAirQualityCache, writeAirQualityCache } from './weatherCacheDb';
import { decodeWmoWeather } from './weatherUtils';

const OPEN_METEO_PARAMS =
  `&current=temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,precipitation,rain,weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,visibility` +
  `&hourly=temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,pressure_msl,wind_speed_10m,wind_direction_10m,precipitation,precipitation_probability,weather_code,wind_gusts_10m,cape,lifted_index,convective_inhibition,wind_speed_850hPa,wind_speed_500hPa,uv_index,visibility` +
  `&daily=temperature_2m_max,temperature_2m_min,apparent_temperature_max,uv_index_max,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,weather_code,sunrise,sunset` +
  `&timezone=America%2FAsuncion&forecast_days=7`;

const OPEN_METEO_ENSEMBLE_PARAMS =
  `&current=precipitation,rain,showers,weather_code,cloud_cover,wind_gusts_10m` +
  `&hourly=precipitation,weather_code,wind_gusts_10m,cape` +
  `&timezone=America%2FAsuncion&forecast_days=1`;

const OPEN_METEO_AQ_PARAMS = `&current=us_aqi,pm2_5,pm10&timezone=America%2FAsuncion`;
const COOLDOWN_STORAGE_KEY = 'alertapy_om_cooldown_until';
const DEFAULT_429_COOLDOWN_MS = 60 * 1000;
const MAX_429_COOLDOWN_MS = 60 * 60 * 1000; // Hasta 1 hora
const DEFAULT_OPEN_METEO_TIMEOUT_MS = 15_000;

export class HttpStatusError extends Error {
  status: number;
  retryAfterMs?: number;

  constructor(status: number, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'HttpStatusError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

export function parseRetryAfterMs(res: Response, nowMs = Date.now()): number {
  const retryAfter = res.headers.get('Retry-After');
  if (retryAfter) {
    const secs = Number(retryAfter.trim());
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(MAX_429_COOLDOWN_MS, Math.max(5_000, secs * 1000));
    }
    const dateMs = Date.parse(retryAfter);
    if (Number.isFinite(dateMs)) {
      const diffMs = dateMs - nowMs;
      if (diffMs > 0) {
        return Math.min(MAX_429_COOLDOWN_MS, Math.max(5_000, diffMs));
      }
    }
  }
  const reset = res.headers.get('X-RateLimit-Reset');
  if (reset) {
    const resetSec = Number(reset.trim());
    if (Number.isFinite(resetSec)) {
      const diffMs = resetSec * 1000 - nowMs;
      if (diffMs > 1000 && diffMs <= MAX_429_COOLDOWN_MS) {
        return Math.max(5_000, diffMs + 1000);
      }
    }
  }
  return DEFAULT_429_COOLDOWN_MS;
}

export function getOpenMeteoCooldownMs(): number {
  try {
    const raw = localStorage.getItem(COOLDOWN_STORAGE_KEY);
    if (!raw) return 0;
    const until = Number(raw);
    if (!Number.isFinite(until)) return 0;
    const remaining = until - Date.now();
    if (remaining <= 0) {
      localStorage.removeItem(COOLDOWN_STORAGE_KEY);
      return 0;
    }
    return remaining;
  } catch {
    return 0;
  }
}

export function setOpenMeteoCooldown(ms: number): void {
  try {
    const clamped = Math.min(MAX_429_COOLDOWN_MS, Math.max(0, ms));
    localStorage.setItem(COOLDOWN_STORAGE_KEY, String(Date.now() + clamped));
  } catch {
    // Ignore storage errors
  }
}

export function clearOpenMeteoCooldown(): void {
  try {
    localStorage.removeItem(COOLDOWN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function createAbortError(message = 'Consulta cancelada'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function waitAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, ms));
  if (signal.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchWithExponentialRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delay = 800,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) throw createAbortError();
  try {
    return await fn();
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) throw err;
    // Never retry 4xx client/rate-limit errors in a tight loop; only retry network or 5xx
    if (err instanceof HttpStatusError && err.status >= 400 && err.status < 500) {
      throw err;
    }
    if (retries <= 1) throw err;
    await waitAbortable(delay, signal);
    return fetchWithExponentialRetry(fn, retries - 1, delay * 2, signal);
  }
}

export interface OpenMeteoFetchOptions {
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  errorContext?: string;
}

export async function openMeteoFetch(
  url: string,
  options: OpenMeteoFetchOptions = {}
): Promise<Response> {
  const {
    fetchFn = fetch,
    signal,
    timeoutMs = DEFAULT_OPEN_METEO_TIMEOUT_MS,
    retries = 3,
    retryDelayMs = 800,
    errorContext = 'Open-Meteo',
  } = options;

  if (signal?.aborted) {
    throw createAbortError();
  }

  const cooldownMs = getOpenMeteoCooldownMs();
  if (cooldownMs > 0) {
    throw new HttpStatusError(
      429,
      `Límite temporal de ${errorContext} (429). Reintento en ${Math.ceil(cooldownMs / 1000)} s.`,
      cooldownMs
    );
  }

  return fetchWithExponentialRetry(
    async () => {
      if (signal?.aborted) throw createAbortError();
      const attemptCooldown = getOpenMeteoCooldownMs();
      if (attemptCooldown > 0) {
        throw new HttpStatusError(
          429,
          `Límite temporal de ${errorContext} (429). Reintento en ${Math.ceil(attemptCooldown / 1000)} s.`,
          attemptCooldown
        );
      }

      const controller = new AbortController();
      let timedOut = false;
      const onExternalAbort = () => controller.abort();
      if (signal) {
        if (signal.aborted) throw createAbortError();
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }
      const timeoutId =
        timeoutMs > 0
          ? setTimeout(() => {
              timedOut = true;
              controller.abort();
            }, timeoutMs)
          : null;

      try {
        const res = await fetchFn(url, { signal: controller.signal });
        if (!res.ok) {
          if (res.status === 429) {
            const retryAfterMs = parseRetryAfterMs(res);
            setOpenMeteoCooldown(retryAfterMs);
            throw new HttpStatusError(
              429,
              `Límite temporal ${errorContext} (HTTP 429)`,
              retryAfterMs
            );
          }
          throw new HttpStatusError(
            res.status,
            `Error al consultar ${errorContext} (HTTP ${res.status})`
          );
        }
        return res;
      } catch (err) {
        if (timedOut && isAbortError(err) && !signal?.aborted) {
          throw new Error(`Tiempo de espera agotado al consultar ${errorContext} (${timeoutMs} ms).`, {
            cause: err,
          });
        }
        throw err;
      } finally {
        if (timeoutId !== null) clearTimeout(timeoutId);
        signal?.removeEventListener('abort', onExternalAbort);
      }
    },
    retries,
    retryDelayMs,
    signal
  );
}

async function trySameOriginJson(
  path: string,
  timeoutMs = 6_000,
  externalSignal?: AbortSignal
): Promise<unknown | null> {
  if (typeof window === 'undefined' || externalSignal?.aborted) return null;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.toLowerCase().includes('application/json')) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

let inFlightParaguayWeather: Promise<DepartmentWeather[]> | null = null;

export async function fetchParaguayLiveWeather(
  prefs: UserAlertPreferences,
  options: Pick<OpenMeteoFetchOptions, 'fetchFn' | 'signal' | 'timeoutMs'> = {}
): Promise<DepartmentWeather[]> {
  if (!options.fetchFn && !options.signal && inFlightParaguayWeather) {
    return inFlightParaguayWeather;
  }

  const run = async (): Promise<DepartmentWeather[]> => {
    // Prefer zero-config Vercel CDN snapshot (/api/weather-snapshot) when deployed on Vercel
    if (!options.fetchFn) {
      const edgeRaw = await trySameOriginJson('/api/weather-snapshot', 6_500, options.signal);
      if (options.signal?.aborted) throw createAbortError();
      if (edgeRaw && typeof edgeRaw === 'object') {
        const edgeObj = edgeRaw as {
          forecast?: unknown;
          icon?: unknown;
          gfs?: unknown;
          airQuality?: unknown;
        };
        try {
          const list = validateOpenMeteoResponse(edgeObj.forecast, PARAGUAY_DEPARTMENTS.length);
          const iconList =
            Array.isArray(edgeObj.icon) && edgeObj.icon.length === PARAGUAY_DEPARTMENTS.length
              ? (edgeObj.icon as Record<string, unknown>[])
              : null;
          const gfsList =
            Array.isArray(edgeObj.gfs) && edgeObj.gfs.length === PARAGUAY_DEPARTMENTS.length
              ? (edgeObj.gfs as Record<string, unknown>[])
              : null;
          let aqList: Record<string, unknown>[] =
            Array.isArray(edgeObj.airQuality) &&
            edgeObj.airQuality.length === PARAGUAY_DEPARTMENTS.length
              ? (edgeObj.airQuality as Record<string, unknown>[])
              : [];
          if (aqList.length > 0) {
            await writeAirQualityCache(aqList);
          } else {
            aqList = (await readAirQualityCache()) ?? [];
          }
          return PARAGUAY_DEPARTMENTS.map((dept, index) => {
            const secondary: Record<string, unknown>[] = [];
            if (iconList?.[index]) secondary.push(iconList[index]);
            if (gfsList?.[index]) secondary.push(gfsList[index]);
            return parseOpenMeteoItem(list[index], aqList[index], dept, prefs, false, secondary);
          });
        } catch {
          // Malformed edge response: fall back transparently to direct Open-Meteo
        }
      }
    }

    const cooldownMs = getOpenMeteoCooldownMs();
    if (cooldownMs > 0) {
      throw new HttpStatusError(
        429,
        `Límite temporal de Open-Meteo (429). Reintento en ${Math.ceil(cooldownMs / 1000)} s.`,
        cooldownMs
      );
    }

    const lats = PARAGUAY_DEPARTMENTS.map((d) => d.lat.toFixed(4)).join(',');
    const lons = PARAGUAY_DEPARTMENTS.map((d) => d.lon.toFixed(4)).join(',');

    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}${OPEN_METEO_PARAMS}`;
    const iconUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}${OPEN_METEO_ENSEMBLE_PARAMS}&models=icon_seamless`;
    const gfsUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}${OPEN_METEO_ENSEMBLE_PARAMS}&models=gfs_seamless`;
    const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}${OPEN_METEO_AQ_PARAMS}`;

    const fetchEnsembleSafe = async (url: string): Promise<Record<string, unknown>[] | null> => {
      try {
        const res = await openMeteoFetch(url, {
          ...options,
          retries: 1,
          errorContext: 'Open-Meteo Ensemble',
        });
        const json: unknown = await res.json();
        const arr = Array.isArray(json) ? json : [json];
        return arr.length === PARAGUAY_DEPARTMENTS.length ? (arr as Record<string, unknown>[]) : null;
      } catch {
        return null;
      }
    };

    const [forecastRes, iconList, gfsList] = await Promise.all([
      openMeteoFetch(forecastUrl, {
        ...options,
        retries: 3,
        retryDelayMs: 800,
        errorContext: 'Open-Meteo',
      }),
      fetchEnsembleSafe(iconUrl),
      fetchEnsembleSafe(gfsUrl),
    ]);

    const data: unknown = await forecastRes.json();
    const list = validateOpenMeteoResponse(data, PARAGUAY_DEPARTMENTS.length);

    let aqList = (await readAirQualityCache()) ?? [];
    if (aqList.length === 0) {
      try {
        const aqRes = await openMeteoFetch(aqUrl, {
          ...options,
          retries: 1,
          errorContext: 'Open-Meteo Calidad de Aire',
        });
        const aqData = await aqRes.json();
        const parsedAq = Array.isArray(aqData) ? aqData : [aqData];
        if (parsedAq.length === PARAGUAY_DEPARTMENTS.length) {
          aqList = parsedAq;
          await writeAirQualityCache(parsedAq);
        }
      } catch {
        aqList = [];
      }
    }

    const isStaleFromSw = forecastRes.headers?.get('x-alertapy-stale') === 'true';

    return PARAGUAY_DEPARTMENTS.map((dept, index) => {
      const item = list[index];
      const aqItem = aqList[index];
      const secondary: Record<string, unknown>[] = [];
      if (iconList?.[index]) secondary.push(iconList[index]);
      if (gfsList?.[index]) secondary.push(gfsList[index]);
      const parsed = parseOpenMeteoItem(item, aqItem, dept, prefs, false, secondary);
      if (isStaleFromSw) {
        parsed.isServedFromStaleCache = true;
      }
      return parsed;
    });
  };

  if (!options.fetchFn && !options.signal) {
    inFlightParaguayWeather = run().finally(() => {
      inFlightParaguayWeather = null;
    });
    return inFlightParaguayWeather;
  }

  return run();
}

export async function fetchCustomPointWeather(
  lat: number,
  lon: number,
  nearestDept: ParaguayDepartment,
  prefs: UserAlertPreferences,
  options: Pick<OpenMeteoFetchOptions, 'fetchFn' | 'signal' | 'timeoutMs'> = {}
): Promise<DepartmentWeather> {
  const cooldownMs = getOpenMeteoCooldownMs();
  if (cooldownMs > 0) {
    throw new HttpStatusError(
      429,
      `Límite temporal de Open-Meteo (429). Reintento en ${Math.ceil(cooldownMs / 1000)} s.`,
      cooldownMs
    );
  }

  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}${OPEN_METEO_PARAMS}`;
  const iconUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}${OPEN_METEO_ENSEMBLE_PARAMS}&models=icon_seamless`;
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}${OPEN_METEO_AQ_PARAMS}`;

  const [forecastRes, iconItem] = await Promise.all([
    openMeteoFetch(forecastUrl, {
      ...options,
      retries: 3,
      retryDelayMs: 800,
      errorContext: 'Open-Meteo (punto)',
    }),
    (async () => {
      try {
        const r = await openMeteoFetch(iconUrl, {
          ...options,
          retries: 1,
          errorContext: 'Open-Meteo ICON (punto)',
        });
        return (await r.json()) as Record<string, unknown>;
      } catch (err) {
        if (isAbortError(err)) throw err;
        return null;
      }
    })(),
  ]);

  const rawItem: unknown = await forecastRes.json();
  const [item] = validateOpenMeteoResponse(rawItem, 1);
  let aqItem: Record<string, unknown> | undefined;
  try {
    const aqRes = await openMeteoFetch(aqUrl, {
      ...options,
      retries: 1,
      errorContext: 'Open-Meteo Calidad de Aire (punto)',
    });
    aqItem = await aqRes.json();
  } catch (err) {
    if (isAbortError(err)) throw err;
    aqItem = undefined;
  }

  const customDept: ParaguayDepartment = {
    ...nearestDept,
    id: `point_${lat.toFixed(3)}_${lon.toFixed(3)}`,
    name: `Punto (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
    capital: `Cerca de ${nearestDept.name}`,
    lat,
    lon,
  };
  return parseOpenMeteoItem(item, aqItem, customDept, prefs, true, iconItem ? [iconItem] : []);
}

export function projectDepartmentWeatherAtHour(
  dw: DepartmentWeather,
  hourOffset: number,
  prefs: UserAlertPreferences
): DepartmentWeather {
  if (hourOffset <= 0 || !dw.hourly[hourOffset]) return dw;
  const pt = dw.hourly[hourOffset];
  const prevIdx = Math.max(0, hourOffset - 3);
  const prevPressure = dw.hourly[prevIdx]?.pressureMsl;
  const trend =
    pt.pressureMsl !== null && prevPressure !== null && prevPressure !== undefined
      ? Number((pt.pressureMsl - prevPressure).toFixed(1))
      : null;
  const rainSlice = dw.hourly.slice(hourOffset, Math.min(dw.hourly.length, hourOffset + 6));
  const hasPrecip = rainSlice.some((h) => h.precipitation !== null);
  const rainWindow = hasPrecip
    ? rainSlice.reduce((acc, h) => acc + (h.precipitation ?? 0), 0)
    : null;

  return evaluateDepartmentHazards(
    {
      ...dw,
      timestamp: pt.fullTime,
      temperature: pt.temperature,
      apparentTemperature: pt.apparentTemperature,
      relativeHumidity: pt.relativeHumidity,
      dewPoint: pt.dewPoint,
      precipitation: pt.precipitation,
      rain: pt.precipitation,
      weatherCode: pt.weatherCode,
      weatherLabel: decodeWmoWeather(pt.weatherCode).label,
      cloudCover: pt.cloudCover,
      cloudCoverLow: pt.cloudCoverLow,
      cloudCoverMid: pt.cloudCoverMid,
      cloudCoverHigh: pt.cloudCoverHigh,
      surfacePressure: pt.pressureMsl,
      pressureMsl: pt.pressureMsl,
      pressureTrend3h: trend,
      windSpeed: pt.windSpeed,
      windGusts: pt.windGusts,
      windDirection: pt.windDirection,
      cape: pt.cape,
      liftedIndex: pt.liftedIndex ?? null,
      convectiveInhibition: pt.convectiveInhibition ?? null,
      windShear850To500Kmh: pt.windShear850To500Kmh ?? null,
      uvIndex: pt.uvIndex,
      visibilityKm: pt.visibilityKm,
      rain6hAccumulated: rainWindow,
    },
    prefs
  );
}

export function parseRainViewerResponse(json: unknown): RainViewerData {
  if (!json || typeof json !== 'object') {
    throw new Error('Respuesta de RainViewer inválida');
  }
  const obj = json as {
    host?: unknown;
    generated?: unknown;
    radar?: { past?: unknown };
  };
  const pastRaw = Array.isArray(obj.radar?.past) ? obj.radar.past : [];
  const frames = pastRaw
    .filter(
      (f): f is { time: number; path: string } =>
        Boolean(f) &&
        typeof f === 'object' &&
        typeof (f as { time?: unknown }).time === 'number' &&
        typeof (f as { path?: unknown }).path === 'string' &&
        (f as { path: string }).path.startsWith('/') &&
        !(f as { path: string }).path.startsWith('//')
    )
    .map((f) => ({
      time: f.time,
      path: f.path,
    }));

  const defaultHost = 'https://tilecache.rainviewer.com';
  let safeHost = defaultHost;
  if (typeof obj.host === 'string' && obj.host.trim().length > 0) {
    try {
      const parsed = new URL(obj.host.trim());
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol === 'https:' &&
        (host === 'rainviewer.com' || host.endsWith('.rainviewer.com'))
      ) {
        safeHost = parsed.origin;
      }
    } catch {
      safeHost = defaultHost;
    }
  }

  return {
    host: safeHost,
    generated: typeof obj.generated === 'number' ? obj.generated : undefined,
    frames,
  };
}

export async function fetchRainViewerRadarStatus(
  fetchFn: typeof fetch = fetch,
  retries = 3
): Promise<RainViewerFetchResult> {
  try {
    if (fetchFn === fetch && typeof window !== 'undefined') {
      const edgeJson = await trySameOriginJson('/api/radar-snapshot', 5_000);
      if (edgeJson) {
        try {
          const edgeData = parseRainViewerResponse(edgeJson);
          if (edgeData.frames.length > 0) {
            return { ok: true, data: edgeData, fetchedAt: Date.now() };
          }
        } catch {
          // Fall back to direct RainViewer API
        }
      }
    }

    const res = await fetchWithExponentialRetry(async () => {
      const r = await fetchFn('https://api.rainviewer.com/public/weather-maps.json');
      if (!r.ok) {
        throw new HttpStatusError(r.status, `RainViewer respondió HTTP ${r.status}`);
      }
      return r;
    }, retries, 50);
    const json: unknown = await res.json();
    const data = parseRainViewerResponse(json);
    if (data.frames.length === 0) {
      return { ok: false, error: 'RainViewer sin cuadros de radar disponibles en este momento.' };
    }
    return { ok: true, data, fetchedAt: Date.now() };
  } catch (err) {
    if (err instanceof HttpStatusError) {
      return {
        ok: false,
        status: err.status,
        error:
          err.status === 429
            ? 'Límite temporal de RainViewer (HTTP 429).'
            : `No se pudo cargar RainViewer (HTTP ${err.status}).`,
      };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al consultar RainViewer.',
    };
  }
}

export async function fetchRainViewerRadar(fetchFn: typeof fetch = fetch): Promise<RainViewerData | null> {
  const result = await fetchRainViewerRadarStatus(fetchFn);
  return result.ok ? result.data : null;
}
