import type {
  DepartmentWeather,
  HazardSeverity,
  RainViewerData,
  UserAlertPreferences,
} from './weatherTypes';
import type { AlertLogItem } from './pushService';

export const ALLOWED_REALEARTH_PRODUCTS = [
  'NOAA-ERR',
  'G19-ABI-FD-BAND13',
  'G19-ABI-FD-BAND13-GRAD',
  'G19-ABI-FD-geo-color',
  'glmgroupdensity',
] as const;

export const ALLOWED_SEVERITIES: ReadonlyArray<HazardSeverity> = [
  'sin_datos',
  'normal',
  'precaucion',
  'peligro',
  'extremo',
];

export const ALLOWED_SIREN_TONES: ReadonlyArray<UserAlertPreferences['sirenTone']> = [
  'defensa_civil',
  'tornado_wail',
  'pulso_electrico',
];

export const ADMIN_EMAIL = 'servernogardru@gmail.com';
export const RADAR_HOST_REGEX = /^https:\/\/([a-z0-9-]+\.)?rainviewer\.com$/;
export const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export interface RadarSnapshotRecord {
  snapshotType: 'radar';
  host: string;
  generated?: number;
  frames: Array<{ time: number; path: string }>;
  updatedAtMs: number;
  sourceLabel: string;
  updatedBy: string;
}

export interface RealEarthSnapshotRecord {
  snapshotType: 'realearth';
  products: Record<string, string[]>;
  updatedAtMs: number;
  sourceLabel: string;
  updatedBy: string;
}

export interface CompactDepartmentSummary {
  id: string;
  temperature: number | null;
  apparentTemperature: number | null;
  relativeHumidity: number | null;
  precipitation: number | null;
  weatherCode: number | null;
  pressureMsl: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  uvIndex: number | null;
  usAqi: number | null;
  overallSeverity: HazardSeverity;
  dataTimestampMs: number;
}

export interface WeatherSummarySnapshotRecord {
  snapshotType: 'weather_summary';
  departmentCount: number;
  dataTimestampMs: number;
  updatedAtMs: number;
  sourceLabel: string;
  updatedBy: string;
  departments: CompactDepartmentSummary[];
}

export interface PushSubscriptionPayload {
  endpoint: string;
  p256dh: string;
  auth: string;
  monitoredDepartmentIds: string[];
  deviceLabel: string;
  active: boolean;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function clampText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed.slice(0, maxLen);
}

function nullableFinite(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function isFreshSnapshot(
  updatedAtMs: number | null | undefined,
  maxAgeMs: number,
  nowMs = Date.now()
): boolean {
  if (typeof updatedAtMs !== 'number' || !Number.isFinite(updatedAtMs) || updatedAtMs <= 0) {
    return false;
  }
  const age = nowMs - updatedAtMs;
  return age >= -5 * 60 * 1000 && age <= maxAgeMs;
}

export function sanitizeRadarSnapshotPayload(raw: unknown): RainViewerData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.snapshotType !== 'radar') return null;
  const host = typeof obj.host === 'string' && RADAR_HOST_REGEX.test(obj.host)
    ? obj.host
    : null;
  if (!host || !Array.isArray(obj.frames)) return null;

  const frames: Array<{ time: number; path: string }> = [];
  for (const item of obj.frames.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Record<string, unknown>;
    if (
      typeof f.time === 'number' &&
      Number.isFinite(f.time) &&
      f.time > 0 &&
      typeof f.path === 'string' &&
      f.path.startsWith('/') &&
      !f.path.startsWith('//') &&
      f.path.length <= 120
    ) {
      frames.push({ time: f.time, path: f.path });
    }
  }
  if (frames.length === 0) return null;

  const generated =
    typeof obj.generated === 'number' && Number.isFinite(obj.generated) && obj.generated >= 0
      ? obj.generated
      : undefined;
  return { host, generated, frames };
}

export function buildRadarSnapshotDoc(
  data: RainViewerData,
  uid: string,
  nowMs = Date.now(),
  sourceLabel = 'RainViewer API'
): RadarSnapshotRecord | null {
  if (!VALID_ID_REGEX.test(uid)) return null;
  const host = RADAR_HOST_REGEX.test(data.host) ? data.host : 'https://tilecache.rainviewer.com';
  const frames = data.frames
    .filter(
      (f) =>
        Number.isFinite(f.time) &&
        f.time > 0 &&
        typeof f.path === 'string' &&
        f.path.startsWith('/') &&
        !f.path.startsWith('//') &&
        f.path.length <= 120
    )
    .slice(-30)
    .map((f) => ({ time: f.time, path: f.path }));
  if (frames.length === 0) return null;

  const record: RadarSnapshotRecord = {
    snapshotType: 'radar',
    host,
    frames,
    updatedAtMs: nowMs,
    sourceLabel: clampText(sourceLabel, 80, 'RainViewer API'),
    updatedBy: uid,
  };
  if (typeof data.generated === 'number' && Number.isFinite(data.generated) && data.generated >= 0) {
    record.generated = data.generated;
  }
  return record;
}

export function sanitizeRealEarthSnapshotPayload(raw: unknown): Record<string, string[]> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.snapshotType !== 'realearth' || !obj.products || typeof obj.products !== 'object') {
    return null;
  }
  const src = obj.products as Record<string, unknown>;
  const out: Record<string, string[]> = {};
  for (const key of ALLOWED_REALEARTH_PRODUCTS) {
    const arr = src[key];
    if (!Array.isArray(arr)) continue;
    const clean = arr
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 40)
      .slice(-24);
    if (clean.length > 0) {
      out[key] = clean;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function buildRealEarthSnapshotDoc(
  timesMap: Record<string, string[]>,
  uid: string,
  nowMs = Date.now(),
  sourceLabel = 'SSEC RealEarth'
): RealEarthSnapshotRecord | null {
  if (!VALID_ID_REGEX.test(uid)) return null;
  const products: Record<string, string[]> = {};
  for (const key of ALLOWED_REALEARTH_PRODUCTS) {
    const arr = timesMap[key];
    if (!Array.isArray(arr)) continue;
    const clean = arr
      .map((v) => String(v).trim())
      .filter((v) => v.length > 0 && v.length <= 40)
      .slice(-24);
    if (clean.length > 0) {
      products[key] = clean;
    }
  }
  if (Object.keys(products).length === 0) return null;
  return {
    snapshotType: 'realearth',
    products,
    updatedAtMs: nowMs,
    sourceLabel: clampText(sourceLabel, 80, 'SSEC RealEarth'),
    updatedBy: uid,
  };
}

export function buildWeatherSummarySnapshotDoc(
  weatherList: DepartmentWeather[],
  uid: string,
  nowMs = Date.now(),
  sourceLabel = 'Open-Meteo'
): WeatherSummarySnapshotRecord | null {
  if (!VALID_ID_REGEX.test(uid) || weatherList.length === 0) return null;
  const departments: CompactDepartmentSummary[] = weatherList
    .filter((dw) => typeof dw.department.id === 'string' && VALID_ID_REGEX.test(dw.department.id))
    .slice(0, 25)
    .map((dw) => ({
      id: dw.department.id.slice(0, 64),
      temperature: nullableFinite(dw.temperature),
      apparentTemperature: nullableFinite(dw.apparentTemperature),
      relativeHumidity: nullableFinite(dw.relativeHumidity),
      precipitation: nullableFinite(dw.precipitation),
      weatherCode: nullableFinite(dw.weatherCode),
      pressureMsl: nullableFinite(dw.pressureMsl),
      windSpeed: nullableFinite(dw.windSpeed),
      windGusts: nullableFinite(dw.windGusts),
      uvIndex: nullableFinite(dw.uvIndex),
      usAqi: nullableFinite(dw.usAqi),
      overallSeverity: ALLOWED_SEVERITIES.includes(dw.overallSeverity) ? dw.overallSeverity : 'sin_datos',
      dataTimestampMs:
        typeof dw.dataTimestampMs === 'number' && Number.isFinite(dw.dataTimestampMs)
          ? dw.dataTimestampMs
          : nowMs,
    }));
  if (departments.length === 0) return null;

  const dataTimestampMs = departments.reduce(
    (minTs, d) => Math.min(minTs, d.dataTimestampMs),
    departments[0].dataTimestampMs
  );

  return {
    snapshotType: 'weather_summary',
    departmentCount: departments.length,
    dataTimestampMs,
    updatedAtMs: nowMs,
    sourceLabel: clampText(sourceLabel, 80, 'Open-Meteo'),
    updatedBy: uid,
    departments,
  };
}

export function sanitizeWeatherSummaryPayload(raw: unknown): WeatherSummarySnapshotRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.snapshotType !== 'weather_summary' || !Array.isArray(obj.departments)) return null;
  const updatedAtMs = typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
    ? obj.updatedAtMs
    : 0;
  const dataTimestampMs =
    typeof obj.dataTimestampMs === 'number' && Number.isFinite(obj.dataTimestampMs)
      ? obj.dataTimestampMs
      : updatedAtMs;
  if (updatedAtMs <= 0 || dataTimestampMs <= 0) return null;

  const departments: CompactDepartmentSummary[] = [];
  for (const item of obj.departments.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Record<string, unknown>;
    if (typeof d.id !== 'string' || !VALID_ID_REGEX.test(d.id) || d.id.length > 64) continue;
    const sev = ALLOWED_SEVERITIES.includes(d.overallSeverity as HazardSeverity)
      ? (d.overallSeverity as HazardSeverity)
      : 'sin_datos';
    departments.push({
      id: d.id,
      temperature: nullableFinite(d.temperature),
      apparentTemperature: nullableFinite(d.apparentTemperature),
      relativeHumidity: nullableFinite(d.relativeHumidity),
      precipitation: nullableFinite(d.precipitation),
      weatherCode: nullableFinite(d.weatherCode),
      pressureMsl: nullableFinite(d.pressureMsl),
      windSpeed: nullableFinite(d.windSpeed),
      windGusts: nullableFinite(d.windGusts),
      uvIndex: nullableFinite(d.uvIndex),
      usAqi: nullableFinite(d.usAqi),
      overallSeverity: sev,
      dataTimestampMs:
        typeof d.dataTimestampMs === 'number' && Number.isFinite(d.dataTimestampMs)
          ? d.dataTimestampMs
          : dataTimestampMs,
    });
  }
  if (departments.length === 0) return null;

  return {
    snapshotType: 'weather_summary',
    departmentCount: departments.length,
    dataTimestampMs,
    updatedAtMs,
    sourceLabel: clampText(obj.sourceLabel, 80, 'Open-Meteo'),
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : 'system',
    departments,
  };
}

export function buildPreferencesDoc(prefs: UserAlertPreferences, ownerId: string) {
  const monitoredDepartmentIds = Array.from(
    new Set(
      prefs.monitoredDepartmentIds.filter(
        (id) => typeof id === 'string' && VALID_ID_REGEX.test(id) && id.length <= 64
      )
    )
  ).slice(0, 25);

  return {
    ownerId,
    monitoredDepartmentIds,
    windGustThresholdKmh: clampNum(prefs.windGustThresholdKmh, 35, 120, 60),
    rainThresholdMmh: clampNum(prefs.rainThresholdMmh, 5, 60, 20),
    heatThresholdC: clampNum(prefs.heatThresholdC, 32, 48, 38),
    uvThreshold: clampNum(prefs.uvThreshold, 5, 13, 8),
    aqiThreshold: clampNum(prefs.aqiThreshold, 60, 250, 120),
    alertElectrocution: Boolean(prefs.alertElectrocution),
    alertTornado: Boolean(prefs.alertTornado),
    alertWind: Boolean(prefs.alertWind),
    alertFlood: Boolean(prefs.alertFlood),
    alertHeat: Boolean(prefs.alertHeat),
    alertUv: Boolean(prefs.alertUv),
    alertAirQuality: Boolean(prefs.alertAirQuality),
    advanceAlertsEnabled: Boolean(prefs.advanceAlertsEnabled),
    advanceLeadHours: Math.round(clampNum(prefs.advanceLeadHours, 2, 24, 6)),
    sirenEnabled: Boolean(prefs.sirenEnabled),
    sirenTone: ALLOWED_SIREN_TONES.includes(prefs.sirenTone) ? prefs.sirenTone : 'defensa_civil',
    sirenVolume: clampNum(prefs.sirenVolume, 0.1, 1, 0.8),
    pushEnabled: Boolean(prefs.pushEnabled),
    autoSirenOnExtreme: Boolean(prefs.autoSirenOnExtreme),
  };
}

export function parsePreferencesDoc(raw: unknown): Partial<UserAlertPreferences> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  return {
    monitoredDepartmentIds: Array.isArray(obj.monitoredDepartmentIds)
      ? obj.monitoredDepartmentIds.filter((x): x is string => typeof x === 'string')
      : undefined,
    windGustThresholdKmh:
      typeof obj.windGustThresholdKmh === 'number' ? obj.windGustThresholdKmh : undefined,
    rainThresholdMmh: typeof obj.rainThresholdMmh === 'number' ? obj.rainThresholdMmh : undefined,
    heatThresholdC: typeof obj.heatThresholdC === 'number' ? obj.heatThresholdC : undefined,
    uvThreshold: typeof obj.uvThreshold === 'number' ? obj.uvThreshold : undefined,
    aqiThreshold: typeof obj.aqiThreshold === 'number' ? obj.aqiThreshold : undefined,
    alertElectrocution:
      typeof obj.alertElectrocution === 'boolean' ? obj.alertElectrocution : undefined,
    alertTornado: typeof obj.alertTornado === 'boolean' ? obj.alertTornado : undefined,
    alertWind: typeof obj.alertWind === 'boolean' ? obj.alertWind : undefined,
    alertFlood: typeof obj.alertFlood === 'boolean' ? obj.alertFlood : undefined,
    alertHeat: typeof obj.alertHeat === 'boolean' ? obj.alertHeat : undefined,
    alertUv: typeof obj.alertUv === 'boolean' ? obj.alertUv : undefined,
    alertAirQuality: typeof obj.alertAirQuality === 'boolean' ? obj.alertAirQuality : undefined,
    advanceAlertsEnabled:
      typeof obj.advanceAlertsEnabled === 'boolean' ? obj.advanceAlertsEnabled : undefined,
    advanceLeadHours: typeof obj.advanceLeadHours === 'number' ? obj.advanceLeadHours : undefined,
    sirenEnabled: typeof obj.sirenEnabled === 'boolean' ? obj.sirenEnabled : undefined,
    sirenTone: ALLOWED_SIREN_TONES.includes(obj.sirenTone as UserAlertPreferences['sirenTone'])
      ? (obj.sirenTone as UserAlertPreferences['sirenTone'])
      : undefined,
    sirenVolume: typeof obj.sirenVolume === 'number' ? obj.sirenVolume : undefined,
    pushEnabled: typeof obj.pushEnabled === 'boolean' ? obj.pushEnabled : undefined,
    autoSirenOnExtreme:
      typeof obj.autoSirenOnExtreme === 'boolean' ? obj.autoSirenOnExtreme : undefined,
  };
}

export function buildAlertHistoryDoc(item: AlertLogItem, ownerId: string) {
  const deptId = VALID_ID_REGEX.test(item.departmentId) ? item.departmentId.slice(0, 64) : 'all';
  return {
    ownerId,
    departmentId: deptId,
    departmentName: clampText(item.departmentName, 80, 'Paraguay'),
    severity: ALLOWED_SEVERITIES.includes(item.severity) ? item.severity : 'normal',
    title: clampText(item.title, 160, 'Alerta meteorológica'),
    body: clampText(item.body, 800, 'Se detectó un evento meteorológico.'),
    hazards: Array.isArray(item.hazards)
      ? item.hazards
          .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
          .slice(0, 12)
          .map((h) => h.trim().slice(0, 80))
      : [],
    timestampLabel: clampText(item.timestamp, 40, '--:--'),
    pushDispatched: Boolean(item.pushDispatched),
    sirenTriggered: Boolean(item.sirenTriggered),
  };
}

export function parseAlertHistoryDoc(id: string, raw: unknown): AlertLogItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.title !== 'string' || typeof obj.body !== 'string') return null;
  return {
    id,
    timestamp: clampText(obj.timestampLabel, 40, '--:--'),
    departmentId: clampText(obj.departmentId, 64, 'all'),
    departmentName: clampText(obj.departmentName, 80, 'Paraguay'),
    severity: ALLOWED_SEVERITIES.includes(obj.severity as HazardSeverity)
      ? (obj.severity as HazardSeverity)
      : 'normal',
    title: clampText(obj.title, 160, 'Alerta'),
    body: clampText(obj.body, 800, ''),
    hazards: Array.isArray(obj.hazards)
      ? obj.hazards.filter((h): h is string => typeof h === 'string').slice(0, 12)
      : [],
    pushDispatched: Boolean(obj.pushDispatched),
    sirenTriggered: Boolean(obj.sirenTriggered),
  };
}

export function buildPushSubscriptionDoc(payload: PushSubscriptionPayload, ownerId: string) {
  if (!payload.endpoint.startsWith('https://') || payload.endpoint.length > 1000) return null;
  if (payload.p256dh.length < 16 || payload.p256dh.length > 256) return null;
  if (payload.auth.length < 8 || payload.auth.length > 128) return null;
  return {
    ownerId,
    endpoint: payload.endpoint,
    p256dh: payload.p256dh,
    auth: payload.auth,
    monitoredDepartmentIds: Array.from(
      new Set(
        payload.monitoredDepartmentIds.filter(
          (id) => typeof id === 'string' && VALID_ID_REGEX.test(id) && id.length <= 64
        )
      )
    ).slice(0, 25),
    deviceLabel: clampText(payload.deviceLabel, 80, 'Navegador PWA'),
    active: Boolean(payload.active),
  };
}

/** Deterministic safe Firestore doc ID for a push endpoint (`^[a-zA-Z0-9_-]+$`). */
export function derivePushSubscriptionId(endpoint: string): string {
  let h1 = 0xdeadbeef ^ endpoint.length;
  let h2 = 0x41c6ce57 ^ endpoint.length;
  for (let i = 0; i < endpoint.length; i += 1) {
    const ch = endpoint.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `push_${part1}${part2}_${endpoint.length}`;
}

export function sanitizeAlertDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return cleaned.length > 0 ? cleaned : `alert_${Date.now()}`;
}
