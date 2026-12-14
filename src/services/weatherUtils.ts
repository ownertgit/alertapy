import type { DepartmentWeather, UserAlertPreferences } from './weatherTypes';

export const DEFAULT_PREFERENCES: UserAlertPreferences = {
  monitoredDepartmentIds: ['asuncion', 'central', 'limpio', 'alto_parana', 'itapua'],
  windGustThresholdKmh: 60,
  rainThresholdMmh: 15,
  heatThresholdC: 38,
  uvThreshold: 8,
  aqiThreshold: 120,
  alertElectrocution: true,
  alertTornado: true,
  alertWind: true,
  alertFlood: true,
  alertHeat: true,
  alertUv: true,
  alertAirQuality: true,
  advanceAlertsEnabled: true,
  advanceLeadHours: 12,
  sirenEnabled: true,
  sirenTone: 'defensa_civil',
  sirenVolume: 0.7,
  pushEnabled: false,
  autoSirenOnExtreme: true,
};

export function parseNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function decodeWmoWeather(code: number | null): { label: string; isStorm: boolean; isRain: boolean } {
  if (code === null || code === undefined) return { label: 'Sin datos', isStorm: false, isRain: false };
  if (code === 0) return { label: 'Cielo despejado', isStorm: false, isRain: false };
  if (code <= 3) return { label: 'Nubosidad variable', isStorm: false, isRain: false };
  if (code === 45 || code === 48) return { label: 'Niebla / Neblina', isStorm: false, isRain: false };
  if (code >= 51 && code <= 57) return { label: 'Llovizna', isStorm: false, isRain: true };
  if (code >= 61 && code <= 65) return { label: 'Lluvia moderada a fuerte', isStorm: false, isRain: true };
  if (code >= 66 && code <= 67) return { label: 'Lluvia engelante', isStorm: false, isRain: true };
  if (code >= 80 && code <= 82) return { label: 'Chaparrones intensos', isStorm: false, isRain: true };
  if (code === 95) return { label: 'Tormenta eléctrica', isStorm: true, isRain: true };
  if (code === 96 || code === 99) return { label: 'Tormenta severa con granizo', isStorm: true, isRain: true };
  return { label: 'Condición variable', isStorm: false, isRain: false };
}

export function windDirectionToCompass(deg: number | null): string {
  if (deg === null || deg === undefined) return '--';
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
}

export function windFlowToCompass(fromDeg: number | null): string {
  if (fromDeg === null || fromDeg === undefined) return '--';
  return windDirectionToCompass((fromDeg + 180) % 360);
}

export function formatDayLabel(dateStr: string, index: number): string {
  if (index === 0) return 'Hoy';
  if (index === 1) return 'Mañana';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const txt = dt.toLocaleDateString('es-PY', { weekday: 'short', timeZone: 'America/Asuncion' });
    return txt.charAt(0).toUpperCase() + txt.slice(1).replace('.', '');
  } catch {
    return dateStr.slice(5);
  }
}

export interface DepartmentSummaryInput {
  cloudCover: number | null;
  cloudCoverHigh: number | null;
  temperature: number | null;
  apparentTemperature: number | null;
  relativeHumidity: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  flowCompass: string;
  precipitation: number | null;
  rain6hAccumulated: number | null;
  uvIndex: number | null;
  uvRiskLabel: DepartmentWeather['uvRiskLabel'];
  aqAvailable: boolean;
  usAqi: number | null;
  airQualityLabel: DepartmentWeather['airQualityLabel'];
  visibilityKm: number | null;
  pressureMsl: number | null;
  pressureTrend3h: number | null;
  pressureTrendLabel: DepartmentWeather['pressureTrendLabel'];
  cycScore: number | null;
  tornadoLabel: DepartmentWeather['tornadoPotentialLabel'];
  cape: number | null;
  elecScore: number | null;
  elecLabel: DepartmentWeather['electrocutionRiskLabel'];
  isStorm: boolean;
  hotspot: string;
  prefs: UserAlertPreferences;
}

export function buildDepartmentDescription(input: DepartmentSummaryInput): string {
  const cloudSummary =
    input.cloudCover !== null
      ? input.cloudCover >= 80
        ? `Cobertura nubosa densa (${Math.round(input.cloudCover)}%${input.cloudCoverHigh !== null && input.cloudCoverHigh >= 55 ? ', topes fríos en IR' : ''})`
        : input.cloudCover >= 40
        ? `Nubosidad variable (${Math.round(input.cloudCover)}%)`
        : input.cloudCover >= 15
        ? `Pocas nubes (${Math.round(input.cloudCover)}%)`
        : `Cielo despejado (${Math.round(input.cloudCover)}% nubes)`
      : 'Nubosidad sin datos';

  const tempHeatPart =
    input.temperature !== null
      ? `${input.temperature.toFixed(1)}°C${input.apparentTemperature !== null ? ` (ST ${input.apparentTemperature.toFixed(1)}°C` : ''}${input.relativeHumidity !== null ? `, hum. ${Math.round(input.relativeHumidity)}%)` : ')'}`
      : 'Temperatura sin datos';

  const windPart =
    input.windSpeed !== null
      ? input.windGusts !== null && input.windGusts >= input.prefs.windGustThresholdKmh
        ? `viento de ${Math.round(input.windSpeed)} km/h hacia el ${input.flowCompass} con ráfagas de ${Math.round(input.windGusts)} km/h`
        : `viento a ${Math.round(input.windSpeed)} km/h hacia el ${input.flowCompass}${input.windGusts !== null ? ` (ráf. ${Math.round(input.windGusts)} km/h)` : ''}`
      : 'Viento sin datos';

  const rainPart =
    input.precipitation !== null
      ? input.precipitation >= input.prefs.rainThresholdMmh
        ? `lluvia intensa de ${input.precipitation.toFixed(1)} mm/h con riesgo estimado de raudales en ${input.hotspot}`
        : input.precipitation >= 0.4
        ? `lluvia activa de ${input.precipitation.toFixed(1)} mm/h${input.rain6hAccumulated !== null ? ` (próx. 6h: ${input.rain6hAccumulated.toFixed(1)} mm)` : ''}`
        : input.precipitation >= 0.1
        ? `llovizna o lluvia débil de ${input.precipitation.toFixed(1)} mm/h${input.rain6hAccumulated !== null ? ` (próx. 6h: ${input.rain6hAccumulated.toFixed(1)} mm)` : ''}`
        : input.isStorm
        ? `tormenta eléctrica activa en la zona${input.rain6hAccumulated !== null ? ` (próx. 6h: ${input.rain6hAccumulated.toFixed(1)} mm)` : ''}`
        : `sin lluvias activas${input.rain6hAccumulated !== null ? ` (próx. 6h: ${input.rain6hAccumulated.toFixed(1)} mm)` : ''}`
      : 'Precipitación sin datos';

  const extras: string[] = [];
  if (input.uvIndex !== null && input.uvIndex >= 6) extras.push(`UV ${input.uvIndex.toFixed(1)} (${input.uvRiskLabel})`);
  if (input.aqAvailable && input.usAqi !== null && input.usAqi >= 80) extras.push(`calidad aire AQI ${Math.round(input.usAqi)} (${input.airQualityLabel})`);
  if (input.visibilityKm !== null && input.visibilityKm <= 5) extras.push(`visibilidad ${input.visibilityKm.toFixed(1)} km`);
  if (input.pressureTrend3h !== null && input.pressureTrend3h <= -2.5) extras.push(`presión ${input.pressureTrendLabel.toLowerCase()} (${input.pressureTrend3h.toFixed(1)} hPa/3h)`);
  if (input.cycScore !== null && (input.cycScore >= 50 || input.tornadoLabel === 'Extremo' || input.tornadoLabel === 'Elevado')) {
    extras.push(`convección severa ${input.pressureMsl !== null ? `${Math.round(input.pressureMsl)} hPa` : ''} / CAPE ${input.cape !== null ? Math.round(input.cape) : 'S/D'}`);
  } else if (input.pressureMsl !== null && input.pressureMsl <= 1003 && (input.windGusts === null || input.windGusts < 55) && !input.isStorm) {
    extras.push(`presión ${Math.round(input.pressureMsl)} hPa (baja térmica sin tormenta)`);
  }
  if (input.elecScore !== null && input.elecScore >= 50) {
    extras.push(`riesgo estimado eléctrico ${input.elecLabel.toLowerCase()}`);
  }

  const extraSuffix = extras.length > 0 ? ` ${extras.join(' · ')}.` : '';
  return `${cloudSummary}, ${tempHeatPart}, ${windPart} y ${rainPart}.${extraSuffix}`;
}
