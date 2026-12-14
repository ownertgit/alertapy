import { maxSeverity, type HazardSeverity } from '../lib/severity';
import type { DepartmentWeather, HazardDetail, UserAlertPreferences } from './weatherTypes';

export interface AtmosphericEvaluationResult {
  overall: HazardSeverity;
  hazards: HazardDetail[];
  heatRiskLabel: DepartmentWeather['heatRiskLabel'];
  uvRiskLabel: DepartmentWeather['uvRiskLabel'];
  airQualityLabel: DepartmentWeather['airQualityLabel'];
  aqAvailable: boolean;
}

export function evaluateAtmosphericHazards(params: {
  temperature: number | null;
  apparentTemperature: number | null;
  relativeHumidity: number | null;
  uvIndex: number | null;
  visibilityKm: number | null;
  airQualityAvailable: boolean;
  usAqi: number | null;
  pm25: number | null;
  prefs: UserAlertPreferences;
}): AtmosphericEvaluationResult {
  const {
    temperature,
    apparentTemperature,
    relativeHumidity,
    uvIndex: uv,
    visibilityKm,
    airQualityAvailable,
    usAqi,
    pm25,
    prefs,
  } = params;

  const hazards: HazardDetail[] = [];
  let overall: HazardSeverity = 'normal';

  let heatRiskLabel: DepartmentWeather['heatRiskLabel'] = 'Sin datos';
  if (temperature !== null || apparentTemperature !== null) {
    const temp = temperature ?? apparentTemperature ?? 0;
    const appTemp = apparentTemperature ?? temperature ?? temp;
    const heatMetric = Math.max(appTemp, temp);
    heatRiskLabel = 'Normal';

    if (appTemp >= 45 || temp >= 41) {
      heatRiskLabel = 'Extremo';
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'calor_extremo',
        label: 'Calor Excesivo Extremo (Golpe de Calor)',
        severity: 'extremo',
        summary: `Temperatura ${temp.toFixed(1)}°C con sensación térmica de ${appTemp.toFixed(1)}°C${relativeHumidity !== null ? ` (${Math.round(relativeHumidity)}% hum.)` : ''}. Alto riesgo de golpe de calor; evite exposición solar.`,
        metricValue: `ST ${appTemp.toFixed(1)} °C`,
      });
    } else if (heatMetric >= prefs.heatThresholdC) {
      heatRiskLabel = 'Alto';
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'calor_extremo',
        label: 'Alerta de Calor Excesivo',
        severity: 'peligro',
        summary: `Sensación térmica de ${appTemp.toFixed(1)}°C (${temp.toFixed(1)}°C reales). Hidrátese frecuentemente.`,
        metricValue: `ST ${appTemp.toFixed(1)} °C`,
      });
    } else if (heatMetric >= Math.max(33, prefs.heatThresholdC - 4)) {
      heatRiskLabel = 'Moderado';
      overall = maxSeverity(overall, 'precaucion');
      hazards.push({
        type: 'calor_extremo',
        label: 'Calor Intenso',
        severity: 'precaucion',
        summary: `Sensación térmica de ${appTemp.toFixed(1)}°C. Mantenga hidratación.`,
        metricValue: `ST ${appTemp.toFixed(1)} °C`,
      });
    }
  }

  let uvRiskLabel: DepartmentWeather['uvRiskLabel'] = 'Sin datos';
  if (uv !== null) {
    uvRiskLabel =
      uv >= 11 ? 'Extremo' : uv >= 8 ? 'Muy Alto' : uv >= 6 ? 'Alto' : uv >= 3 ? 'Moderado' : 'Bajo';
    if (uv >= 11) {
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'uv_extremo',
        label: 'Radiación UV Extrema',
        severity: 'extremo',
        summary: `Índice UV ${uv.toFixed(1)}: daño en minutos. Evite sol directo de 10:00 a 16:00; use FPS 50+ y gorra.`,
        metricValue: `UV ${uv.toFixed(1)}`,
      });
    } else if (uv >= prefs.uvThreshold) {
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'uv_extremo',
        label: 'Alerta por Rayos UV Muy Altos',
        severity: 'peligro',
        summary: `Índice UV ${uv.toFixed(1)}: busque sombra y use protector solar FPS 50+.`,
        metricValue: `UV ${uv.toFixed(1)}`,
      });
    } else if (uv >= 6) {
      overall = maxSeverity(overall, 'precaucion');
      hazards.push({
        type: 'uv_extremo',
        label: 'Radiación UV Alta',
        severity: 'precaucion',
        summary: `Índice UV ${uv.toFixed(1)}: protección solar recomendada al aire libre.`,
        metricValue: `UV ${uv.toFixed(1)}`,
      });
    }
  }

  if (visibilityKm !== null) {
    if (visibilityKm <= 0.5) {
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'visibilidad_baja',
        label: 'Visibilidad Crítica en Ruta',
        severity: 'extremo',
        summary: `Visibilidad reducida a ${(visibilityKm * 1000).toFixed(0)} m. Circule con luces bajas y extrema precaución.`,
        metricValue: `${visibilityKm.toFixed(2)} km`,
      });
    } else if (visibilityKm <= 1.5) {
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'visibilidad_baja',
        label: 'Visibilidad Muy Reducida',
        severity: 'peligro',
        summary: `Visibilidad de ${visibilityKm.toFixed(1)} km en rutas.`,
        metricValue: `${visibilityKm.toFixed(1)} km`,
      });
    } else if (visibilityKm <= 4.0) {
      overall = maxSeverity(overall, 'precaucion');
      hazards.push({
        type: 'visibilidad_baja',
        label: 'Visibilidad Moderada / Neblina',
        severity: 'precaucion',
        summary: `Visibilidad limitada a ${visibilityKm.toFixed(1)} km por humedad o precipitación.`,
        metricValue: `${visibilityKm.toFixed(1)} km`,
      });
    }
  }

  let airQualityLabel: DepartmentWeather['airQualityLabel'] = 'No disponible';
  const aqAvailable = airQualityAvailable && usAqi !== null;

  if (aqAvailable && usAqi !== null) {
    airQualityLabel =
      usAqi >= 301
        ? 'Peligrosa'
        : usAqi >= 201
        ? 'Muy Insalubre'
        : usAqi >= 151
        ? 'Insalubre'
        : usAqi >= 101
        ? 'Sensible'
        : usAqi >= 51
        ? 'Moderada'
        : 'Buena';

    if (usAqi >= 201 || (pm25 !== null && pm25 >= 125)) {
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'aire_insalubre',
        label: 'Humo Crítico / Aire Muy Insalubre',
        severity: 'extremo',
        summary: `Calidad del aire AQI ${Math.round(usAqi)}${pm25 !== null ? ` (PM2.5: ${pm25.toFixed(0)} µg/m³)` : ''} por humo. Evite actividades al aire libre y use mascarilla N95.`,
        metricValue: `AQI ${Math.round(usAqi)}${pm25 !== null ? ` · ${pm25.toFixed(0)} µg/m³` : ''}`,
      });
    } else if (usAqi >= prefs.aqiThreshold || (pm25 !== null && pm25 >= 55)) {
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'aire_insalubre',
        label: 'Alerta por Humo y Calidad del Aire',
        severity: 'peligro',
        summary: `Aire insalubre (AQI ${Math.round(usAqi)}${pm25 !== null ? ` · PM2.5 ${pm25.toFixed(0)} µg/m³` : ''}). Grupos vulnerables deben permanecer bajo techo.`,
        metricValue: `AQI ${Math.round(usAqi)}`,
      });
    } else if (usAqi >= 85 || (pm25 !== null && pm25 >= 28)) {
      overall = maxSeverity(overall, 'precaucion');
      hazards.push({
        type: 'aire_insalubre',
        label: 'Presencia de Humo / Aire Moderado-Sensible',
        severity: 'precaucion',
        summary: `AQI ${Math.round(usAqi)}${pm25 !== null ? ` (PM2.5 ${pm25.toFixed(0)} µg/m³)` : ''}. Reduzca esfuerzo físico prolongado al aire libre.`,
        metricValue: `AQI ${Math.round(usAqi)}`,
      });
    }
  }

  return { overall, hazards, heatRiskLabel, uvRiskLabel, airQualityLabel, aqAvailable };
}
