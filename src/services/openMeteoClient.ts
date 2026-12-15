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
  `&hourly=temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,pressure_msl,wind_speed_10m,wind_direction_10m,precipitation,precipitation_probability,weather_code,wind_gusts_10m,cape,uv_index,visibility` +
  `&daily=temperature_2m_max,temperature_2m_min,apparent_temperature_max,uv_index_max,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,weather_code,sunrise,sunset` +
  `&timezone=America%2FAsuncion&forecast_days=7`;

const OPEN_METEO_ENSEMBLE_PARAMS =
  `&current=precipitation,rain,showers,weather_code,cloud_cover,wind_gusts_10m` +
  `&hourly=precipitation,weather_code,wind_gusts_10m,cape` +
  `&timezone=America%2FAsuncion&forecast_days=1`;

const OPEN_METEO_AQ_PARAMS = `&current=us_aqi,pm2_5,pm10&timezone=America%2FAsuncion`;
const COOLDOWN_STORAGE_KEY = 'alertapy_om_cooldown_until';
const DEFAULT_429_COOLDOWN_MS = 60 * 1000;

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

function parseRetryAfterMs(res: Response): number {
  const retryAfter = res.headers.get('Retry-After');
  if (retryAfter) {
    const secs = Number(retryAfter);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(120_000, Math.max(5_000, secs * 1000));
    }
  }
  const reset = res.headers.get('X-RateLimit-Reset');
  if (reset) {
    const resetSec = Number(reset);
    if (Number.isFinite(resetSec)) {
      const diffMs = resetSec * 1000 - Date.now();
      if (diffMs > 1000 && diffMs <= 120_000) {
        return diffMs + 1000;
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

function setOpenMeteoCooldown(ms: number): void {
  try {
    localStorage.setItem(COOLDOWN_STORAGE_KEY, String(Date.now() + ms));
  } catch {
    // Ignore storage errors
  }
}

export async function fetchWithExponentialRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delay = 800
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    // Never retry 4xx client/rate-limit errors in a tight loop; only retry network or 5xx
    if (err instanceof HttpStatusError && err.status >= 400 && err.status < 500) {
      throw err;
    }
    if (retries <= 1) throw err;
    await new Promise((resolve) => setTimeout(resolve, delay));
    return fetchWithExponentialRetry(fn, retries - 1, delay * 2);
  }
}

let inFlightParaguayWeather: Promise<DepartmentWeather[]> | null = null;

export async function fetchParaguayLiveWeather(prefs: UserAlertPreferences): Promise<DepartmentWeather[]> {
  if (inFlightParaguayWeather) {
    return inFlightParaguayWeather;
  }

  const run = async (): Promise<DepartmentWeather[]> => {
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
        const res = await fetch(url);
        if (!res.ok) return null;
        const json: unknown = await res.json();
        const arr = Array.isArray(json) ? json : [json];
        return arr.length === PARAGUAY_DEPARTMENTS.length ? (arr as Record<string, unknown>[]) : null;
      } catch {
        return null;
      }
    };

    const [forecastRes, iconList, gfsList] = await Promise.all([
      fetchWithExponentialRetry(
        async () => {
          const res = await fetch(forecastUrl);
          if (!res.ok) {
            if (res.status === 429) {
              const retryAfterMs = parseRetryAfterMs(res);
              setOpenMeteoCooldown(retryAfterMs);
              throw new HttpStatusError(429, `Límite temporal Open-Meteo (HTTP 429)`, retryAfterMs);
            }
            throw new HttpStatusError(res.status, `Error al consultar Open-Meteo (HTTP ${res.status})`);
          }
          return res;
        },
        3,
        800
      ),
      fetchEnsembleSafe(iconUrl),
      fetchEnsembleSafe(gfsUrl),
    ]);

    const data: unknown = await forecastRes.json();
    const list = validateOpenMeteoResponse(data, PARAGUAY_DEPARTMENTS.length);

    let aqList = (await readAirQualityCache()) ?? [];
    if (aqList.length === 0) {
      try {
        const aqRes = await fetch(aqUrl);
        if (aqRes.ok) {
          const aqData = await aqRes.json();
          const parsedAq = Array.isArray(aqData) ? aqData : [aqData];
          if (parsedAq.length === PARAGUAY_DEPARTMENTS.length) {
            aqList = parsedAq;
            await writeAirQualityCache(parsedAq);
          }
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

  inFlightParaguayWeather = run().finally(() => {
    inFlightParaguayWeather = null;
  });

  return inFlightParaguayWeather;
}

export async function fetchCustomPointWeather(
  lat: number,
  lon: number,
  nearestDept: ParaguayDepartment,
  prefs: UserAlertPreferences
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
    fetchWithExponentialRetry(
      async () => {
        const res = await fetch(forecastUrl);
        if (!res.ok) {
          if (res.status === 429) {
            const retryAfterMs = parseRetryAfterMs(res);
            setOpenMeteoCooldown(retryAfterMs);
            throw new HttpStatusError(
              429,
              `No se pudo obtener el pronóstico para esta coordenada (429)`,
              retryAfterMs
            );
          }
          throw new HttpStatusError(
            res.status,
            `No se pudo obtener el pronóstico para esta coordenada (${res.status})`
          );
        }
        return res;
      },
      3,
      800
    ),
    (async () => {
      try {
        const r = await fetch(iconUrl);
        if (!r.ok) return null;
        return (await r.json()) as Record<string, unknown>;
      } catch {
        return null;
      }
    })(),
  ]);

  const rawItem: unknown = await forecastRes.json();
  const [item] = validateOpenMeteoResponse(rawItem, 1);
  let aqItem: Record<string, unknown> | undefined;
  try {
    const aqRes = await fetch(aqUrl);
    if (aqRes.ok) {
      aqItem = await aqRes.json();
    }
  } catch {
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
        (f as { path: string }).path.length > 0
    )
    .map((f) => ({
      time: f.time,
      path: f.path,
    }));

  return {
    host: typeof obj.host === 'string' && obj.host.length > 0 ? obj.host : 'https://tilecache.rainviewer.com',
    generated: typeof obj.generated === 'number' ? obj.generated : undefined,
    frames,
  };
}

export async function fetchRainViewerRadarStatus(
  fetchFn: typeof fetch = fetch,
  retries = 3
): Promise<RainViewerFetchResult> {
  try {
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
