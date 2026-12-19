import { maxSeverity, type HazardSeverity } from '../lib/severity';
import type { DepartmentWeather, HazardDetail, UserAlertPreferences } from './weatherTypes';
import { buildDepartmentDescription, decodeWmoWeather, windFlowToCompass } from './weatherUtils';
import { evaluateAtmosphericHazards } from './atmosphericEvaluators';

export type RawDepartmentWeather = Omit<
  DepartmentWeather,
  | 'overallSeverity'
  | 'hazards'
  | 'electrocutionRiskScore'
  | 'electrocutionRiskLabel'
  | 'tornadoPotentialLabel'
  | 'cycloneRiskScore'
  | 'cyclonePotentialLabel'
  | 'heatRiskLabel'
  | 'uvRiskLabel'
  | 'airQualityLabel'
  | 'pressureTrendLabel'
  | 'departmentDescription'
>;

export function computeWindThresholds(windGustThresholdKmh: number): {
  warn: number;
  danger: number;
  extreme: number;
  hurricane: number;
} {
  const danger = Math.max(35, windGustThresholdKmh);
  const warn = Math.max(20, Math.min(danger - 1, danger - 12));
  const extreme = Math.max(85, danger + 20);
  const hurricane = Math.max(115, extreme);
  return { warn, danger, extreme, hurricane };
}

export function evaluateDepartmentHazards(
  raw: RawDepartmentWeather,
  prefs: UserAlertPreferences
): DepartmentWeather {
  const hasValidMetrics =
    raw.temperature !== null ||
    raw.pressureMsl !== null ||
    raw.windSpeed !== null ||
    raw.precipitation !== null;
  if (!hasValidMetrics) {
    return {
      ...raw,
      overallSeverity: 'sin_datos',
      hazards: [],
      electrocutionRiskScore: null,
      electrocutionRiskLabel: 'Sin datos',
      tornadoPotentialLabel: 'Sin datos',
      cycloneRiskScore: null,
      cyclonePotentialLabel: 'Sin datos',
      heatRiskLabel: 'Sin datos',
      uvRiskLabel: 'Sin datos',
      airQualityLabel: 'No disponible',
      pressureTrendLabel: 'Sin datos',
      departmentDescription: 'Sin datos meteorológicos disponibles para este punto.',
    };
  }

  const hazards: HazardDetail[] = [];
  let overall: HazardSeverity = 'normal';
  const wmo = decodeWmoWeather(raw.weatherCode);

  const windThresholds = computeWindThresholds(prefs.windGustThresholdKmh);
  const gustWarn = windThresholds.warn;
  const gustDanger = windThresholds.danger;
  const gustExtreme = windThresholds.extreme;
  const gustHurricane = windThresholds.hurricane;
  const flowCompass = windFlowToCompass(raw.windDirection);

  if (raw.windGusts !== null) {
    if (raw.windGusts >= gustHurricane) {
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'rafagas',
        label: 'Vientos Huracanados',
        severity: 'extremo',
        summary: `Ráfagas extremas de ${Math.round(raw.windGusts)} km/h hacia el ${flowCompass}: fuerza severa con riesgo de colapso de techos y tendido eléctrico.`,
        metricValue: `${Math.round(raw.windGusts)} km/h → ${flowCompass}`,
      });
    } else if (raw.windGusts >= gustExtreme) {
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'rafagas',
        label: 'Ráfagas Destructivas',
        severity: 'extremo',
        summary: `Ráfagas de ${Math.round(raw.windGusts)} km/h hacia el ${flowCompass}: riesgo de voladura de techos, caída de árboles y columnas.`,
        metricValue: `${Math.round(raw.windGusts)} km/h → ${flowCompass}`,
      });
    } else if (raw.windGusts >= gustDanger) {
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'rafagas',
        label: 'Ráfagas de Viento Fuertes',
        severity: 'peligro',
        summary: `Ráfagas de ${Math.round(raw.windGusts)} km/h hacia el ${flowCompass}: asegure chapas, carteles y evite circular bajo arboledas.`,
        metricValue: `${Math.round(raw.windGusts)} km/h → ${flowCompass}`,
      });
    } else if (raw.windGusts >= gustWarn) {
      overall = maxSeverity(overall, 'precaucion');
      hazards.push({
        type: 'rafagas',
        label: 'Viento en Aumento',
        severity: 'precaucion',
        summary: `Ráfagas de ${Math.round(raw.windGusts)} km/h (hacia ${flowCompass}) pueden desprender ramas y afectar líneas aéreas.`,
        metricValue: `${Math.round(raw.windGusts)} km/h → ${flowCompass}`,
      });
    }
  }

  const rainAcc = raw.rain6hAccumulated ?? 0;
  if (raw.precipitation !== null) {
    if (raw.precipitation >= prefs.rainThresholdMmh * 1.8 || rainAcc >= 55) {
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'inundacion',
        label: 'Raudales Críticos e Inundación',
        severity: 'extremo',
        summary: `Lluvia intensa (${raw.precipitation.toFixed(1)} mm/h${raw.rain6hAccumulated !== null ? ` · próx. 6h: ${raw.rain6hAccumulated.toFixed(0)} mm` : ''}). Raudales peligrosos en ${raw.department.raudalHotspots[0]}.`,
        metricValue: `${raw.precipitation.toFixed(1)} mm/h`,
      });
    } else if (raw.precipitation >= prefs.rainThresholdMmh || rainAcc >= 30) {
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'inundacion',
        label: 'Alerta de Raudales',
        severity: 'peligro',
        summary: `Acumulación rápida (${raw.precipitation.toFixed(1)} mm/h). No intente cruzar calles anegadas a pie ni en vehículo.`,
        metricValue: `${raw.precipitation.toFixed(1)} mm/h`,
      });
    } else if (raw.precipitation >= 5 || rainAcc >= 15) {
      overall = maxSeverity(overall, 'precaucion');
      hazards.push({
        type: 'inundacion',
        label: 'Lluvia Activa y Encharcamientos',
        severity: 'precaucion',
        summary: `Precipitaciones activas (${raw.precipitation.toFixed(1)} mm/h). Posible formación de raudales en zonas bajas.`,
        metricValue: `${raw.precipitation.toFixed(1)} mm/h`,
      });
    }
  }

  let elecScore: number | null = null;
  let elecLabel: DepartmentWeather['electrocutionRiskLabel'] = 'Sin datos';

  if (raw.precipitation !== null || raw.windGusts !== null || raw.weatherCode !== null) {
    let score = 0;
    const p = raw.precipitation ?? 0;
    const g = raw.windGusts ?? 0;
    if (p >= 0.5 || rainAcc >= 8) score += 20;
    if (p >= 10) score += 25;
    if (g >= 45) score += 20;
    if (g >= 65) score += 20;
    if (wmo.isStorm) score += 25;
    if (p < 0.3 && !wmo.isStorm && g < 40) {
      score = Math.min(15, score);
    }
    elecScore = Math.min(100, score);
    elecLabel = elecScore >= 75 ? 'Crítico' : elecScore >= 50 ? 'Alto' : elecScore >= 25 ? 'Moderado' : 'Bajo';

    if (elecScore >= 75) {
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'electrocucion',
        label: 'Riesgo Estimado de Electrocución Extremo',
        severity: 'extremo',
        summary: `Agua acumulada + ráfagas${raw.windGusts !== null ? ` de ${Math.round(raw.windGusts)} km/h` : ''} + actividad eléctrica: riesgo letal por cables caídos en raudales, postes y rejas energizadas (ANDE 160).`,
        metricValue: `Índice ${elecScore}/100`,
      });
    } else if (elecScore >= 50) {
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'electrocucion',
        label: 'Riesgo Estimado de Electrocución Alto',
        severity: 'peligro',
        summary: `Lluvia con viento fuerte puede cortar cables aéreos. Aléjese de charcos bajo tendidos y postes húmedos (ANDE 160).`,
        metricValue: `Índice ${elecScore}/100`,
      });
    } else if (elecScore >= 25 && (wmo.isStorm || (raw.windGusts !== null && raw.windGusts >= 45))) {
      overall = maxSeverity(overall, 'precaucion');
      hazards.push({
        type: 'electrocucion',
        label: 'Precaución por Riesgo Estimado de Electrocución',
        severity: 'precaucion',
        summary: `Suelo húmedo y viento. Evite contacto con columnas o cables sueltos en vía pública.`,
        metricValue: `Índice ${elecScore}/100`,
      });
    }
  }

  let cycScore: number | null = null;
  let cyclonePotentialLabel: DepartmentWeather['cyclonePotentialLabel'] = 'Sin datos';

  if (raw.pressureMsl !== null && raw.windGusts !== null) {
    const hasActiveStormDynamics =
      raw.windGusts >= 58 || (wmo.isStorm && raw.windGusts >= 45) || ((raw.precipitation ?? 0) >= 12 && raw.windGusts >= 42);

    let score = 0;
    if (hasActiveStormDynamics) {
      if (raw.pressureMsl <= 1005) score += 15;
      if (raw.pressureMsl <= 1001) score += 20;
      if (raw.pressureMsl <= 995) score += 25;
      if (raw.windGusts >= 60) score += 15;
      if (raw.windGusts >= 85) score += 20;
      if (wmo.isStorm) score += 10;
      if ((raw.precipitation ?? 0) >= 15) score += 10;
      if (raw.cape !== null && raw.cape >= 1800 && (wmo.isStorm || raw.windGusts >= 60)) score += 10;
    } else if (raw.pressureMsl <= 994 && raw.windGusts >= 45) {
      score = 25;
    }
    cycScore = Math.min(100, score);
    cyclonePotentialLabel =
      cycScore >= 75
        ? 'Vórtice Severo'
        : cycScore >= 50
        ? 'Ciclón / Turbonada'
        : cycScore >= 25
        ? 'Baja Presión'
        : 'Nulo';

    if (cycScore >= 75) {
      overall = maxSeverity(overall, 'extremo');
      hazards.push({
        type: 'ciclon',
        label: 'Sistema Ciclónico Estimado / Baja Presión',
        severity: 'extremo',
        summary: `Presión baja (${Math.round(raw.pressureMsl)} hPa) + tormenta activa + ráfagas de ${Math.round(raw.windGusts)} km/h: posible rotación severa estimada.`,
        metricValue: `${Math.round(raw.pressureMsl)} hPa`,
      });
    } else if (cycScore >= 50) {
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'ciclon',
        label: 'Centro de Baja Presión Activo',
        severity: 'peligro',
        summary: `Baja presión (${Math.round(raw.pressureMsl)} hPa) con ráfagas de ${Math.round(raw.windGusts)} km/h y convección.`,
        metricValue: `${Math.round(raw.pressureMsl)} hPa`,
      });
    }
  }

  let tornadoLabel: DepartmentWeather['tornadoPotentialLabel'] = 'Sin datos';
  if (raw.cape !== null && raw.windGusts !== null) {
    tornadoLabel = 'Nulo';
    const liftedIdx = raw.liftedIndex ?? null;
    const cin = raw.convectiveInhibition ?? null;
    const shear = raw.windShear850To500Kmh ?? null;
    const hasStrongUpperAirCorroboration =
      liftedIdx !== null &&
      liftedIdx <= -6 &&
      (cin === null || cin <= 100) &&
      shear !== null &&
      shear >= 35;

    if (raw.cape >= 2400 && raw.windGusts >= 80 && wmo.isStorm) {
      if (hasStrongUpperAirCorroboration) {
        tornadoLabel = 'Extremo';
        overall = maxSeverity(overall, 'extremo');
        hazards.push({
          type: 'tornado',
          label: 'Riesgo Estimado de Tornado / Supercelda',
          severity: 'extremo',
          summary: `Inestabilidad extrema estimada (CAPE ${Math.round(raw.cape)} J/kg, LI ${liftedIdx.toFixed(1)}, cizalladura 850–500 hPa ~${Math.round(shear)} km/h) y ráfagas de ${Math.round(raw.windGusts)} km/h. Refúgiese en habitación interior sin ventanas.`,
          metricValue: `CAPE ${Math.round(raw.cape)} J/kg`,
        });
      } else {
        tornadoLabel = 'Elevado';
        overall = maxSeverity(overall, 'peligro');
        const upperNote =
          liftedIdx === null && cin === null && shear === null
            ? 'sin variables en altura en la grilla global (~11 km)'
            : cin !== null && cin > 100
            ? `con inhibición convectiva CIN ${Math.round(cin)} J/kg`
            : shear !== null && shear < 35
            ? `con cizalladura 850–500 hPa débil (~${Math.round(shear)} km/h)`
            : 'sin corroboración completa en altura (LI/cizalladura)';
        hazards.push({
          type: 'tornado',
          label: 'Riesgo Estimado de Tornado / Turbonada',
          severity: 'peligro',
          summary: `Inestabilidad alta estimada (CAPE ${Math.round(raw.cape)} J/kg) y ráfagas de ${Math.round(raw.windGusts)} km/h, ${upperNote}. No se confirma supercelda por baja resolución del modelo global.`,
          metricValue: `CAPE ${Math.round(raw.cape)} J/kg`,
        });
      }
    } else if (raw.cape >= 1700 && raw.windGusts >= 60 && wmo.isStorm) {
      tornadoLabel = 'Elevado';
      overall = maxSeverity(overall, 'peligro');
      hazards.push({
        type: 'tornado',
        label: 'Riesgo Estimado de Tornado / Turbonada',
        severity: 'peligro',
        summary: `Supercelda en desarrollo (CAPE ${Math.round(raw.cape)} J/kg). Riesgo estimado de microrráfagas descendentes o vórtices.`,
        metricValue: `CAPE ${Math.round(raw.cape)} J/kg`,
      });
    } else if (raw.cape >= 1200 && (wmo.isStorm || (raw.cloudCover !== null && raw.cloudCover >= 70))) {
      tornadoLabel = 'Bajo';
    }
  }

  if (wmo.isStorm) {
    const stormSev: HazardSeverity = raw.weatherCode !== null && raw.weatherCode >= 96 ? 'extremo' : 'peligro';
    overall = maxSeverity(overall, stormSev);
    hazards.push({
      type: 'tormenta',
      label: raw.weatherCode !== null && raw.weatherCode >= 96 ? 'Tormenta Severa con Granizo' : 'Tormenta Eléctrica Activa',
      severity: stormSev,
      summary: `${wmo.label} detectada. Descargas eléctricas activas; permanezca bajo techo.`,
      metricValue: wmo.label,
    });
  }

  const atm = evaluateAtmosphericHazards({
    temperature: raw.temperature,
    apparentTemperature: raw.apparentTemperature,
    relativeHumidity: raw.relativeHumidity,
    uvIndex: raw.uvIndex,
    visibilityKm: raw.visibilityKm,
    airQualityAvailable: raw.airQualityAvailable,
    usAqi: raw.usAqi,
    pm25: raw.pm25,
    prefs,
  });
  overall = maxSeverity(overall, atm.overall);
  hazards.push(...atm.hazards);

  const pressureTrendLabel: DepartmentWeather['pressureTrendLabel'] =
    raw.pressureTrend3h === null
      ? 'Sin datos'
      : raw.pressureTrend3h <= -3.0
      ? 'Bajando rápido'
      : raw.pressureTrend3h <= -1.2
      ? 'En descenso'
      : raw.pressureTrend3h >= 1.8
      ? 'En ascenso'
      : 'Estable';

  const departmentDescription = buildDepartmentDescription({
    cloudCover: raw.cloudCover,
    cloudCoverHigh: raw.cloudCoverHigh,
    temperature: raw.temperature,
    apparentTemperature: raw.apparentTemperature,
    relativeHumidity: raw.relativeHumidity,
    windSpeed: raw.windSpeed,
    windGusts: raw.windGusts,
    flowCompass,
    precipitation: raw.precipitation,
    rain6hAccumulated: raw.rain6hAccumulated,
    uvIndex: raw.uvIndex,
    uvRiskLabel: atm.uvRiskLabel,
    aqAvailable: atm.aqAvailable,
    usAqi: raw.usAqi,
    airQualityLabel: atm.airQualityLabel,
    visibilityKm: raw.visibilityKm,
    pressureMsl: raw.pressureMsl,
    pressureTrend3h: raw.pressureTrend3h,
    pressureTrendLabel,
    cycScore,
    tornadoLabel,
    cape: raw.cape,
    elecScore,
    elecLabel,
    isStorm: wmo.isStorm,
    hotspot: raw.department.raudalHotspots[0],
    prefs,
  });

  return {
    ...raw,
    overallSeverity: overall,
    hazards,
    electrocutionRiskScore: elecScore,
    electrocutionRiskLabel: elecLabel,
    tornadoPotentialLabel: tornadoLabel,
    cycloneRiskScore: cycScore,
    cyclonePotentialLabel,
    heatRiskLabel: atm.heatRiskLabel,
    uvRiskLabel: atm.uvRiskLabel,
    airQualityLabel: atm.airQualityLabel,
    pressureTrendLabel,
    departmentDescription,
  };
}
