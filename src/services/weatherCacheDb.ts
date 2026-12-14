import { openDB, type IDBPDatabase } from 'idb';
import type { DepartmentWeather } from './weatherTypes';

export const LEGACY_WEATHER_CACHE_KEY = 'alertapy_weather_cache_v2';
export const MAX_STALE_CACHE_MS = 24 * 60 * 60 * 1000;
const AQ_CACHE_TTL_MS = 30 * 60 * 1000;

const DB_NAME = 'alertapy-weather-db';
const DB_VERSION = 1;
const STORE_NAME = 'telemetry';
const FORECAST_KEY = 'paraguay_forecast';
const AQ_KEY = 'paraguay_aq';

export interface CachedWeatherPayload {
  weather: DepartmentWeather[];
  updatedAt: string;
  timestamp: number;
}

interface CachedAqPayload {
  timestamp: number;
  list: Record<string, unknown>[];
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    }).catch(() => {
      dbPromise = null;
      throw new Error('IndexedDB no disponible');
    });
  }
  return dbPromise;
}

function isValidWeatherPayload(parsed: unknown): parsed is CachedWeatherPayload {
  if (!parsed || typeof parsed !== 'object') return false;
  const p = parsed as Partial<CachedWeatherPayload>;
  if (!Array.isArray(p.weather) || p.weather.length === 0) return false;
  if (!p.weather[0]?.department?.id) return false;
  if (typeof p.timestamp !== 'number' || !Number.isFinite(p.timestamp)) return false;
  const age = Date.now() - p.timestamp;
  return age >= 0 && age < MAX_STALE_CACHE_MS;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22;
}

export async function readWeatherCache(): Promise<CachedWeatherPayload | null> {
  try {
    const db = getDb();
    if (db) {
      const conn = await db;
      const stored = await conn.get(STORE_NAME, FORECAST_KEY);
      if (isValidWeatherPayload(stored)) {
        return {
          weather: stored.weather,
          updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : '--:--',
          timestamp: stored.timestamp,
        };
      }
    }
  } catch {
    // Fallback to legacy localStorage migration check below
  }

  // Migrate legacy localStorage forecast cache once if present
  try {
    const raw = localStorage.getItem(LEGACY_WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    localStorage.removeItem(LEGACY_WEATHER_CACHE_KEY);
    if (isValidWeatherPayload(parsed)) {
      const normalized: CachedWeatherPayload = {
        weather: parsed.weather,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '--:--',
        timestamp: parsed.timestamp,
      };
      await writeWeatherCache(normalized);
      return normalized;
    }
  } catch {
    // Ignore invalid legacy cache
  }
  return null;
}

export async function writeWeatherCache(
  payload: CachedWeatherPayload
): Promise<{ ok: boolean; quotaExceeded?: boolean }> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_WEATHER_CACHE_KEY);
    }
  } catch {
    // Ignore localStorage cleanup errors
  }

  const db = getDb();
  if (!db) return { ok: false };

  try {
    const conn = await db;
    await conn.put(STORE_NAME, payload, FORECAST_KEY);
    return { ok: true };
  } catch (err) {
    if (!isQuotaError(err)) {
      return { ok: false };
    }
    // On QuotaExceededError: prune auxiliary cache and trim hourly series before retrying once
    try {
      const conn = await db;
      await conn.delete(STORE_NAME, AQ_KEY).catch(() => {});
      const compacted: CachedWeatherPayload = {
        ...payload,
        weather: payload.weather.map((dw) => ({
          ...dw,
          hourly: dw.hourly.slice(0, 6),
        })),
      };
      await conn.put(STORE_NAME, compacted, FORECAST_KEY);
      return { ok: true, quotaExceeded: true };
    } catch {
      return { ok: false, quotaExceeded: true };
    }
  }
}

export async function readAirQualityCache(): Promise<Record<string, unknown>[] | null> {
  try {
    const db = getDb();
    if (!db) return null;
    const conn = await db;
    const stored = (await conn.get(STORE_NAME, AQ_KEY)) as CachedAqPayload | undefined;
    if (
      stored &&
      typeof stored.timestamp === 'number' &&
      Date.now() - stored.timestamp < AQ_CACHE_TTL_MS &&
      Array.isArray(stored.list)
    ) {
      return stored.list;
    }
  } catch {
    // Ignore IDB read errors
  }
  return null;
}

export async function writeAirQualityCache(list: Record<string, unknown>[]): Promise<void> {
  try {
    const db = getDb();
    if (!db) return;
    const conn = await db;
    await conn.put(STORE_NAME, { timestamp: Date.now(), list } satisfies CachedAqPayload, AQ_KEY);
  } catch {
    // Ignore IDB quota/write errors for auxiliary AQ cache
  }
}
