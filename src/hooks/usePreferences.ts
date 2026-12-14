import { useCallback, useEffect, useState } from 'react';
import { PARAGUAY_DEPARTMENTS } from '../data/paraguayRegions';
import type { UserAlertPreferences } from '../services/weatherTypes';
import { DEFAULT_PREFERENCES } from '../services/weatherUtils';

const PREFS_STORAGE_KEY = 'alertapy_user_prefs_v2';
const LEGACY_PREFS_KEY = 'alertapy_prefs_v1';
const VALID_DEPT_IDS = new Set(PARAGUAY_DEPARTMENTS.map((d) => d.id));

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.min(max, Math.max(min, val)) : fallback;
}

export function sanitizePreferences(raw: Partial<UserAlertPreferences>): UserAlertPreferences {
  const monitoredDepartmentIds = Array.isArray(raw.monitoredDepartmentIds)
    ? Array.from(
        new Set(
          raw.monitoredDepartmentIds.filter(
            (x): x is string => typeof x === 'string' && VALID_DEPT_IDS.has(x)
          )
        )
      )
    : DEFAULT_PREFERENCES.monitoredDepartmentIds;

  return {
    monitoredDepartmentIds,
    windGustThresholdKmh: clampFinite(
      raw.windGustThresholdKmh,
      35,
      120,
      DEFAULT_PREFERENCES.windGustThresholdKmh
    ),
    rainThresholdMmh: clampFinite(raw.rainThresholdMmh, 5, 60, DEFAULT_PREFERENCES.rainThresholdMmh),
    heatThresholdC: clampFinite(raw.heatThresholdC, 32, 48, DEFAULT_PREFERENCES.heatThresholdC),
    uvThreshold: clampFinite(raw.uvThreshold, 5, 13, DEFAULT_PREFERENCES.uvThreshold),
    aqiThreshold: clampFinite(raw.aqiThreshold, 60, 250, DEFAULT_PREFERENCES.aqiThreshold),
    alertElectrocution:
      typeof raw.alertElectrocution === 'boolean'
        ? raw.alertElectrocution
        : DEFAULT_PREFERENCES.alertElectrocution,
    alertTornado:
      typeof raw.alertTornado === 'boolean' ? raw.alertTornado : DEFAULT_PREFERENCES.alertTornado,
    alertWind:
      typeof raw.alertWind === 'boolean' ? raw.alertWind : DEFAULT_PREFERENCES.alertWind,
    alertFlood:
      typeof raw.alertFlood === 'boolean' ? raw.alertFlood : DEFAULT_PREFERENCES.alertFlood,
    alertHeat:
      typeof raw.alertHeat === 'boolean' ? raw.alertHeat : DEFAULT_PREFERENCES.alertHeat,
    alertUv: typeof raw.alertUv === 'boolean' ? raw.alertUv : DEFAULT_PREFERENCES.alertUv,
    alertAirQuality:
      typeof raw.alertAirQuality === 'boolean'
        ? raw.alertAirQuality
        : DEFAULT_PREFERENCES.alertAirQuality,
    advanceAlertsEnabled:
      typeof raw.advanceAlertsEnabled === 'boolean'
        ? raw.advanceAlertsEnabled
        : DEFAULT_PREFERENCES.advanceAlertsEnabled,
    advanceLeadHours: Math.round(
      clampFinite(raw.advanceLeadHours, 2, 24, DEFAULT_PREFERENCES.advanceLeadHours)
    ),
    sirenEnabled:
      typeof raw.sirenEnabled === 'boolean' ? raw.sirenEnabled : DEFAULT_PREFERENCES.sirenEnabled,
    sirenTone:
      raw.sirenTone === 'defensa_civil' ||
      raw.sirenTone === 'tornado_wail' ||
      raw.sirenTone === 'pulso_electrico'
        ? raw.sirenTone
        : DEFAULT_PREFERENCES.sirenTone,
    sirenVolume: clampFinite(raw.sirenVolume, 0.1, 1, DEFAULT_PREFERENCES.sirenVolume),
    pushEnabled:
      typeof raw.pushEnabled === 'boolean' ? raw.pushEnabled : DEFAULT_PREFERENCES.pushEnabled,
    autoSirenOnExtreme:
      typeof raw.autoSirenOnExtreme === 'boolean'
        ? raw.autoSirenOnExtreme
        : DEFAULT_PREFERENCES.autoSirenOnExtreme,
  };
}

function loadStoredPreferences(): UserAlertPreferences {
  try {
    const saved = localStorage.getItem(PREFS_STORAGE_KEY) ?? localStorage.getItem(LEGACY_PREFS_KEY);
    if (!saved) return DEFAULT_PREFERENCES;
    return sanitizePreferences(JSON.parse(saved) as Partial<UserAlertPreferences>);
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function usePreferences() {
  const [prefs, setPrefs] = useState<UserAlertPreferences>(loadStoredPreferences);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [prefs]);

  const updatePreferences = useCallback(
    (updater: UserAlertPreferences | Partial<UserAlertPreferences> | ((prev: UserAlertPreferences) => UserAlertPreferences)) => {
      setPrefs((prev) => (typeof updater === 'function' ? updater(prev) : { ...prev, ...updater }));
    },
    []
  );

  return { prefs, updatePreferences };
}
