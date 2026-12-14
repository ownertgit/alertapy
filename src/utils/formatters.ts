/**
 * Formatters for meteorological metrics ensuring null values are rendered
 * truthfully as "Sin datos" or "No disponible" rather than false 0 or defaults.
 */

export function formatTemp(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'Sin datos';
  return `${val.toFixed(1)}°C`;
}

export function formatTempShort(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'S/D';
  return `${Math.round(val)}°`;
}

export function formatApparentTemp(val: number | null | undefined): string {
  if (val === null || val === undefined) return '';
  return `ST ${val.toFixed(1)}°`;
}

export function formatRain(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'Sin datos';
  return `${val.toFixed(1)} mm/h`;
}

export function formatRainSum(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'S/D';
  return `${val.toFixed(1)} mm`;
}

export function formatWind(speed: number | null | undefined, gusts?: number | null | undefined): string {
  if (speed === null || speed === undefined) {
    if (gusts === null || gusts === undefined) return 'Sin datos';
    return `Ráfagas ${Math.round(gusts)} km/h`;
  }
  const base = `${Math.round(speed)} km/h`;
  if (gusts !== null && gusts !== undefined && gusts > speed) {
    return `${base} (ráf. ${Math.round(gusts)} km/h)`;
  }
  return base;
}

export function formatPressure(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'Sin datos';
  return `${Math.round(val)} hPa`;
}

export function formatUv(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'Sin datos';
  return `UV ${val.toFixed(1)}`;
}

export function formatHumidity(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'S/D';
  return `${Math.round(val)}%`;
}

export function formatVisibility(km: number | null | undefined): string {
  if (km === null || km === undefined) return 'Sin datos';
  return `${km.toFixed(1)} km`;
}

export function formatAqi(aqi: number | null | undefined, label: string, available: boolean): string {
  if (!available || aqi === null || aqi === undefined) return 'No disponible';
  return `AQI ${Math.round(aqi)} (${label})`;
}
