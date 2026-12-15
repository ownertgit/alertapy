import type { DepartmentWeather } from '../../services/weatherTypes';
import type { SatelliteMetricFocus } from './radarTypes';

export function getNormalizedMetric(
  dw: DepartmentWeather,
  focus: SatelliteMetricFocus,
  rainThreshold: number,
  windThreshold: number,
  heatThreshold = 38,
  uvThreshold = 8,
  aqiThreshold = 120
): number {
  if (focus === 'calor_uv') {
    const temp = dw.temperature ?? 25;
    const appTemp = dw.apparentTemperature ?? temp;
    const heatMetric = Math.max(appTemp, temp);
    const heatScore = Math.max(0, Math.min(1, (heatMetric - 28) / Math.max(12, heatThreshold - 22)));
    const uvVal = dw.uvIndex ?? 0;
    const uvScore = Math.max(0, Math.min(1, uvVal / Math.max(11, uvThreshold + 2)));
    return Math.max(heatScore, uvScore);
  }
  if (focus === 'aire_humo') {
    if (!dw.airQualityAvailable || dw.usAqi === null) return 0;
    const aqiScore = Math.max(0, Math.min(1, (dw.usAqi - 25) / Math.max(100, aqiThreshold + 40)));
    const vis = dw.visibilityKm ?? 10;
    const visScore = vis <= 4 ? Math.min(1, (4.5 - vis) / 4) : 0;
    return Math.max(aqiScore, visScore);
  }
  if (focus === 'ciclones_tornados') {
    const tornadoScore =
      dw.tornadoPotentialLabel === 'Extremo'
        ? 95
        : dw.tornadoPotentialLabel === 'Elevado'
        ? 72
        : dw.tornadoPotentialLabel === 'Bajo'
        ? 35
        : 0;
    const gustVal = dw.windGusts ?? 0;
    const gustScore = Math.min(100, (gustVal / Math.max(95, windThreshold + 25)) * 85);
    return Math.min(1, Math.max(dw.cycloneRiskScore ?? 0, tornadoScore, gustScore) / 100);
  }
  if (focus === 'electrocucion') {
    return Math.min(1, (dw.electrocutionRiskScore ?? 0) / 100);
  }
  if (focus === 'raudales') {
    const precipVal = dw.precipitation ?? 0;
    const instantRatio = precipVal / Math.max(20, rainThreshold * 1.4);
    const accumRatio = (dw.rain6hAccumulated ?? 0) / 60;
    const wetFloor = precipVal >= 0.5 ? 0.22 : (dw.rain6hAccumulated ?? 0) >= 5 ? 0.24 : 0;
    return Math.min(1, Math.max(instantRatio, accumRatio, wetFloor));
  }
  const precipVal = dw.precipitation ?? 0;
  const code = dw.weatherCode ?? 0;
  const precipScore = Math.min(1, precipVal / Math.max(24, rainThreshold * 1.5));
  const stormFloor =
    code >= 96
      ? 0.85
      : code === 95
      ? 0.6
      : code === 82 || code === 65
      ? 0.58
      : code === 81 || code === 63
      ? 0.42
      : code === 80 || code === 61
      ? 0.28
      : code === 51 || code === 53 || code === 55
      ? 0.22
      : 0;
  const drizzleFloor = precipVal >= 0.1 ? 0.28 : 0;
  return Math.max(precipScore, stormFloor, drizzleFloor);
}

export function interpolateFieldAtLatLon(
  lat: number,
  lon: number,
  depts: DepartmentWeather[],
  focus: SatelliteMetricFocus,
  rainThreshold: number,
  windThreshold: number,
  heatThreshold = 38,
  uvThreshold = 8,
  aqiThreshold = 120
) {
  if (depts.length === 0) {
    return {
      u: 0,
      v: 0,
      gusts: 0,
      cloud: 0,
      cloudHigh: 0,
      cloudMid: 0,
      cloudLow: 0,
      stormCloud: 0,
      value: 0,
      fade: 0,
    };
  }

  let wSum = 0;
  let valWSum = 0;
  let uSum = 0;
  let vSum = 0;
  let gSum = 0;
  let cloudSum = 0;
  let highSum = 0;
  let midSum = 0;
  let lowSum = 0;
  let stormSum = 0;
  let valSum = 0;
  let minDistSq = Infinity;

  for (let i = 0; i < depts.length; i++) {
    const d = depts[i];
    const dLat = lat - d.department.lat;
    const dLon = lon - d.department.lon;
    const distSq = dLat * dLat + dLon * dLon;
    if (distSq < minDistSq) minDistSq = distSq;

    const w = 1 / (distSq + 0.24);
    const valW = 1 / (distSq + 0.012);
    const rad = (((d.windDirection ?? 0) + 180) * Math.PI) / 180;
    const spd = Math.max(6, d.windSpeed ?? 6);
    const val = getNormalizedMetric(d, focus, rainThreshold, windThreshold, heatThreshold, uvThreshold, aqiThreshold);
    const precipVal = d.precipitation ?? 0;
    const capeVal = d.cape ?? 0;
    const isStorm = (d.weatherCode ?? 0) >= 95 || precipVal >= 10 || capeVal >= 2000 ? 1 : 0;

    wSum += w;
    valWSum += valW;
    uSum += Math.sin(rad) * spd * w;
    vSum += Math.cos(rad) * spd * w;
    gSum += (d.windGusts ?? 0) * w;
    cloudSum += (d.cloudCover ?? 0) * w;
    highSum += (d.cloudCoverHigh ?? 0) * w;
    midSum += (d.cloudCoverMid ?? 0) * w;
    lowSum += (d.cloudCoverLow ?? 0) * w;
    stormSum += isStorm * valW;
    valSum += val * valW;
  }

  const fade = minDistSq <= 1.5 ? 1 : Math.max(0, 1 - (minDistSq - 1.5) / 4.0);

  return {
    u: uSum / wSum,
    v: vSum / wSum,
    gusts: gSum / wSum,
    cloud: cloudSum / wSum,
    cloudHigh: highSum / wSum,
    cloudMid: midSum / wSum,
    cloudLow: lowSum / wSum,
    stormCloud: stormSum / valWSum,
    value: valSum / valWSum,
    fade,
  };
}

export function colorForRadarValue(
  v: number,
  colorblindSafe = false
): [number, number, number, number] | null {
  if (v < 0.16) return null;
  if (colorblindSafe) {
    if (v < 0.44) {
      const t = (v - 0.16) / 0.28;
      return [56, 189, 248, Math.round(72 + t * 68)];
    }
    if (v < 0.7) {
      const t = (v - 0.44) / 0.26;
      return [250, Math.round(204 - t * 24), 21, Math.round(140 + t * 38)];
    }
    const t = Math.min(1, (v - 0.7) / 0.3);
    return [Math.round(234 + t * 14), Math.round(88 + t * 26), Math.round(12 + t * 144), Math.round(182 + t * 38)];
  }
  if (v < 0.44) {
    const t = (v - 0.16) / 0.28;
    return [34, 197, 94, Math.round(58 + t * 72)];
  }
  if (v < 0.7) {
    const t = (v - 0.44) / 0.26;
    const r = Math.round(230 + t * 20);
    const g = Math.round(204 - t * 65);
    const b = Math.round(21 + t * 1);
    return [r, g, b, Math.round(130 + t * 44)];
  }
  const t = Math.min(1, (v - 0.7) / 0.3);
  const r = Math.round(249 - t * 10);
  const g = Math.round(115 - t * 55);
  const b = Math.round(22 + t * 46);
  return [r, g, b, Math.round(174 + t * 42)];
}
