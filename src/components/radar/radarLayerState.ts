import { buildGoesRadarTimeline, parseRealEarthTimeEpoch, type GoesRadarFrame } from './goesRadarMath';

export type LayerHealthStatus = 'idle' | 'loading' | 'ok' | 'no_coverage' | 'error';
export type PrecipitationSource = 'goes19' | 'rainviewer';
export type PlaybackSpeed = 0.5 | 1 | 2 | 4;

export const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [0.5, 1, 2, 4];
export const BASE_PLAYBACK_INTERVAL_MS = 900;
export const STALE_FRAME_THRESHOLD_MIN = 35;

export interface UnifiedTimelineFrame extends GoesRadarFrame {
  band13GradTime: string;
  geoColorTime: string;
}

export interface DataAgeInfo {
  ageMinutes: number | null;
  label: string;
  isStale: boolean;
}

export function computeBackoffMs(attempt: number, baseMs = 2000, maxMs = 30000): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
}

export function computeFrameIntervalMs(speed: PlaybackSpeed, baseMs = BASE_PLAYBACK_INTERVAL_MS): number {
  return Math.max(180, Math.round(baseMs / speed));
}

export function computeDataAgeInfo(
  epochMs: number | null,
  nowMs = Date.now(),
  staleThresholdMin = STALE_FRAME_THRESHOLD_MIN
): DataAgeInfo {
  if (epochMs === null || !Number.isFinite(epochMs)) {
    return { ageMinutes: null, label: 'Sin hora de validez', isStale: false };
  }
  const diffMin = Math.max(0, Math.round((nowMs - epochMs) / 60_000));
  const label =
    diffMin < 1
      ? 'hace <1 min'
      : diffMin < 60
      ? `hace ${diffMin} min`
      : `hace ${Math.floor(diffMin / 60)} h ${diffMin % 60} min`;
  return {
    ageMinutes: diffMin,
    label,
    isStale: diffMin > staleThresholdMin,
  };
}

function findNearestTimestamp(
  targetEpochMs: number,
  candidates: readonly string[],
  fallback: string
): string {
  let best = fallback;
  let bestDiff = Infinity;
  for (const raw of candidates) {
    const epoch = parseRealEarthTimeEpoch(raw);
    if (epoch === null) continue;
    const diff = Math.abs(epoch - targetEpochMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = raw;
    }
  }
  return best;
}

/**
 * Construye una línea de tiempo unificada (hasta 2 h = 12 cuadros cada 10 min)
 * emparejando NOAA-ERR + GOES-19 Banda 13 + Banda 13 realzada + GeoColor.
 */
export function buildUnifiedGoesTimeline(params: {
  errTimes: readonly string[];
  band13Times: readonly string[];
  band13GradTimes: readonly string[];
  geoColorTimes: readonly string[];
  maxFrames?: number;
}): UnifiedTimelineFrame[] {
  const { errTimes, band13Times, band13GradTimes, geoColorTimes, maxFrames = 12 } = params;
  const baseFrames = buildGoesRadarTimeline(errTimes, band13Times, maxFrames);
  if (baseFrames.length === 0) return [];

  return baseFrames.map((frame) => ({
    ...frame,
    band13GradTime: findNearestTimestamp(frame.epochMs, band13GradTimes, frame.band13Time),
    geoColorTime: findNearestTimestamp(frame.epochMs, geoColorTimes, frame.band13Time),
  }));
}

export function latLonToTilePixel(
  lat: number,
  lon: number,
  zoom = 7,
  tileSize = 256
): { z: number; x: number; y: number; px: number; py: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const worldX = ((lon + 180) / 360) * n;
  const worldY = ((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n;
  const x = Math.max(0, Math.min(n - 1, Math.floor(worldX)));
  const y = Math.max(0, Math.min(n - 1, Math.floor(worldY)));
  const px = Math.max(0, Math.min(tileSize - 1, Math.floor((worldX - x) * tileSize)));
  const py = Math.max(0, Math.min(tileSize - 1, Math.floor((worldY - y) * tileSize)));
  return { z: zoom, x, y, px, py };
}

export const MAX_RAINVIEWER_LOOP_FRAMES = 7;

export function selectRainViewerWindow<T>(frames: readonly T[], maxFrames = MAX_RAINVIEWER_LOOP_FRAMES): T[] {
  if (frames.length <= maxFrames) return [...frames];
  return frames.slice(frames.length - maxFrames);
}

/**
 * Heurística offline basada en la grilla z=7 medida empíricamente el 2026-12-15
 * cuando no se puede descargar la máscara PNG de RainViewer.
 */
export function isParaguayChacoLikelyUncoveredByDoppler(lat: number, lon: number): boolean {
  return lon < -59.15 || lat > -21.75;
}
