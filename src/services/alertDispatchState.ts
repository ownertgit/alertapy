import { maxSeverity, SEVERITY_RANK, type HazardSeverity } from '../lib/severity';
import type { HazardType } from './weatherTypes';

export const ALERT_COOLDOWN_STORAGE_KEY = 'alertapy_alert_dispatch_state_v1';

export interface DeptAlertTrack {
  lastSeverity: HazardSeverity;
  peakSeverityInWindow: HazardSeverity;
  activeHazards: HazardType[];
  hazardLastDispatchedAt: Partial<Record<HazardType, number>>;
  lastDispatchedAt: number;
}

export type AlertTrackMap = Record<string, DeptAlertTrack>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadPersistedAlertTracks(storage?: StorageLike | null): AlertTrackMap {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return {};
    const raw = store.getItem(ALERT_COOLDOWN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const sanitized: AlertTrackMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const track = value as Partial<DeptAlertTrack>;
      if (
        typeof track.lastSeverity !== 'string' ||
        typeof track.peakSeverityInWindow !== 'string' ||
        typeof track.lastDispatchedAt !== 'number' ||
        !Number.isFinite(track.lastDispatchedAt)
      ) {
        continue;
      }
      sanitized[key] = {
        lastSeverity: track.lastSeverity,
        peakSeverityInWindow: track.peakSeverityInWindow,
        activeHazards: Array.isArray(track.activeHazards)
          ? track.activeHazards.filter((h): h is HazardType => typeof h === 'string')
          : [],
        hazardLastDispatchedAt:
          track.hazardLastDispatchedAt &&
          typeof track.hazardLastDispatchedAt === 'object' &&
          !Array.isArray(track.hazardLastDispatchedAt)
            ? track.hazardLastDispatchedAt
            : {},
        lastDispatchedAt: track.lastDispatchedAt,
      };
    }
    return sanitized;
  } catch {
    return {};
  }
}

export function savePersistedAlertTracks(tracks: AlertTrackMap, storage?: StorageLike | null): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return;
    store.setItem(ALERT_COOLDOWN_STORAGE_KEY, JSON.stringify(tracks));
  } catch {
    // Ignore storage quota errors
  }
}

export function evaluateAlertDispatch(params: {
  severity: HazardSeverity;
  hazardTypes: HazardType[];
  prevTrack: DeptAlertTrack | undefined;
  now: number;
  cooldownMs: number;
}): { shouldDispatch: boolean; nextTrack: DeptAlertTrack | null } {
  const { severity, hazardTypes, prevTrack, now, cooldownMs } = params;

  const isInactive =
    severity === 'normal' || severity === 'sin_datos' || hazardTypes.length === 0;

  if (isInactive) {
    if (!prevTrack) return { shouldDispatch: false, nextTrack: null };
    if (now - prevTrack.lastDispatchedAt >= cooldownMs) {
      return { shouldDispatch: false, nextTrack: null };
    }
    return {
      shouldDispatch: false,
      nextTrack: {
        ...prevTrack,
        lastSeverity: severity,
        activeHazards: [],
      },
    };
  }

  if (!prevTrack) {
    const hazardTimestamps: Partial<Record<HazardType, number>> = {};
    for (const h of hazardTypes) hazardTimestamps[h] = now;
    return {
      shouldDispatch: true,
      nextTrack: {
        lastSeverity: severity,
        peakSeverityInWindow: severity,
        activeHazards: [...hazardTypes],
        hazardLastDispatchedAt: hazardTimestamps,
        lastDispatchedAt: now,
      },
    };
  }

  const withinCooldown = now - prevTrack.lastDispatchedAt < cooldownMs;
  const currRank = SEVERITY_RANK[severity];
  const prevRank = SEVERITY_RANK[prevTrack.lastSeverity];
  const peakRank = SEVERITY_RANK[prevTrack.peakSeverityInWindow];

  const severityRose = currRank > prevRank && (!withinCooldown || currRank > peakRank);

  const newHazardAppeared = hazardTypes.some((h) => {
    if (prevTrack.activeHazards.includes(h)) return false;
    const prevHazardAt = prevTrack.hazardLastDispatchedAt[h] ?? 0;
    return !withinCooldown || now - prevHazardAt >= cooldownMs;
  });

  if (severityRose || newHazardAppeared) {
    const nextTimestamps: Partial<Record<HazardType, number>> = {};
    if (withinCooldown) {
      for (const [k, ts] of Object.entries(prevTrack.hazardLastDispatchedAt)) {
        if (typeof ts === 'number' && now - ts < cooldownMs) {
          nextTimestamps[k as HazardType] = ts;
        }
      }
    }
    for (const h of hazardTypes) {
      nextTimestamps[h] = now;
    }

    return {
      shouldDispatch: true,
      nextTrack: {
        lastSeverity: severity,
        peakSeverityInWindow: withinCooldown
          ? maxSeverity(prevTrack.peakSeverityInWindow, severity)
          : severity,
        activeHazards: [...hazardTypes],
        hazardLastDispatchedAt: nextTimestamps,
        lastDispatchedAt: now,
      },
    };
  }

  return {
    shouldDispatch: false,
    nextTrack: {
      ...prevTrack,
      lastSeverity: severity,
      activeHazards: [...hazardTypes],
    },
  };
}
