import type { DepartmentWeather } from '../../services/weatherService';
import { SEVERITY_RANK } from '../../lib/severity';

export function getPrimaryStormCenters(departments: DepartmentWeather[]): DepartmentWeather[] {
  const candidates = departments
    .filter((d) => (d.cycloneRiskScore ?? 0) >= 55 || d.tornadoPotentialLabel === 'Extremo')
    .sort((a, b) => {
      const aScore = (a.cycloneRiskScore ?? 0) + (a.tornadoPotentialLabel === 'Extremo' ? 30 : 0);
      const bScore = (b.cycloneRiskScore ?? 0) + (b.tornadoPotentialLabel === 'Extremo' ? 30 : 0);
      if (bScore !== aScore) return bScore - aScore;
      return (a.pressureMsl ?? 1013) - (b.pressureMsl ?? 1013);
    });
  return candidates.length > 0 ? [candidates[0]] : [];
}

export function computeHumanSummary(
  departments: DepartmentWeather[],
  primaryStormCenters: DepartmentWeather[]
): string {
  if (departments.length === 0) return 'Cargando estaciones meteorológicas de Paraguay...';
  const validDepts = departments.filter((d) => d.temperature !== null || d.pressureMsl !== null);
  if (validDepts.length / departments.length < 0.6) {
    return 'Datos insuficientes para un resumen confiable';
  }
  const isSim = departments.some((d) => d.isSimulated);
  const simTag = isSim ? '[SIMULACRO] ' : '';
  const sorted = [...departments].sort(
    (a, b) => SEVERITY_RANK[b.overallSeverity] - SEVERITY_RANK[a.overallSeverity]
  );
  const worst = sorted[0];
  if (primaryStormCenters.length > 0) {
    const c = primaryStormCenters[0];
    const pStr = c.pressureMsl !== null ? `${Math.round(c.pressureMsl)} hPa` : 'S/D';
    const gStr = c.windGusts !== null ? `${Math.round(c.windGusts)} km/h` : 'S/D';
    return `${simTag}Sistema severo (${pStr}) en ${c.department.name} · Ráfagas ${gStr}`;
  }
  if (worst && worst.overallSeverity !== 'normal' && worst.overallSeverity !== 'sin_datos') {
    const rStr = worst.precipitation !== null ? `${worst.precipitation.toFixed(1)} mm/h` : 'Lluvia S/D';
    const gStr = worst.windGusts !== null ? `${Math.round(worst.windGusts)} km/h` : 'S/D';
    return `${simTag}Mayor actividad en ${worst.department.name}: ${worst.weatherLabel} · ${rStr} · Ráfagas ${gStr}`;
  }
  const validPrecips = departments.map((d) => d.precipitation).filter((p): p is number => p !== null);
  const maxRain = validPrecips.length > 0 ? Math.max(...validPrecips) : 0;
  const validPressures = departments.map((d) => d.pressureMsl).filter((p): p is number => p !== null);
  const pressSuffix =
    validPressures.length > 0 ? ` · Presión mínima ${Math.round(Math.min(...validPressures))} hPa` : '';
  if (maxRain >= 0.5) {
    return `${simTag}Lluvias leves a moderadas (hasta ${maxRain.toFixed(1)} mm/h)${pressSuffix}`;
  }
  return `${simTag}Sin tormentas severas en Paraguay${pressSuffix} · Tocá cualquier departamento para su descripción`;
}
