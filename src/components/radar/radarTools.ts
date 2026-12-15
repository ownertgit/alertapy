import type { DepartmentWeather } from '../../services/weatherTypes';
import type { PrecipitationSource, SatelliteMetricFocus, SatelliteProduct } from './radarTypes';

export interface LayerOpacities {
  satellite: number;
  precip: number;
  lightning: number;
  wind: number;
  model: number;
}

export const DEFAULT_LAYER_OPACITIES: LayerOpacities = {
  satellite: 1,
  precip: 0.86,
  lightning: 0.92,
  wind: 0.85,
  model: 0.9,
};

export interface RadarUrlState {
  lat: number;
  lon: number;
  z: number;
  satelliteProduct: SatelliteProduct;
  showRadarOverlay: boolean;
  showLightningOverlay: boolean;
  showWindOverlay: boolean;
  precipSource: PrecipitationSource;
  colorblindSafe: boolean;
  forecastHourOffset: number;
}

export interface RulerPoint {
  lat: number;
  lon: number;
}

export interface CursorPixelReadout {
  lat: number;
  lon: number;
  modelTempC: number | null;
  modelWindKmh: number | null;
  modelGustKmh: number | null;
  modelRainMmh: number | null;
  satCloudTopC: number | null;
  observedRainMmh: number | null;
  observedDbz: number | null;
}

const EARTH_RADIUS_KM = 6371;
const COMPASS_POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'] as const;

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function calculatePolylineKm(points: readonly RulerPoint[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineDistanceKm(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
  }
  return Math.round(total * 10) / 10;
}

export function bearingCompass(lat1: number, lon1: number, lat2: number, lon2: number): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lon2 - lon1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const idx = Math.round(deg / 22.5) % 16;
  return COMPASS_POINTS[idx];
}

const VALID_SAT_PRODUCTS: readonly SatelliteProduct[] = ['infrared', 'cloud_top', 'infrared_color', 'geocolor'];

export function parseRadarUrlState(search: string): Partial<RadarUrlState> {
  const params = new URLSearchParams(search);
  const result: Partial<RadarUrlState> = {};

  const latRaw = params.get('lat');
  const lonRaw = params.get('lon');
  if (latRaw !== null && lonRaw !== null) {
    const lat = Number(latRaw);
    const lon = Number(lonRaw);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -40 && lat <= -5 && lon >= -72 && lon <= -42) {
      result.lat = Math.round(lat * 1000) / 1000;
      result.lon = Math.round(lon * 1000) / 1000;
    }
  }

  const zRaw = params.get('z');
  if (zRaw !== null) {
    const z = Number(zRaw);
    if (Number.isFinite(z) && z >= 5 && z <= 14) {
      result.z = Math.round(z);
    }
  }

  const layerRaw = params.get('layer');
  if (layerRaw) {
    const tokens = layerRaw
      .split(/[+,]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const satToken = tokens.find((tok): tok is SatelliteProduct =>
      (VALID_SAT_PRODUCTS as readonly string[]).includes(tok)
    );
    if (satToken) result.satelliteProduct = satToken;
    else if (tokens.includes('ir')) result.satelliteProduct = 'infrared';

    if (tokens.includes('rv') || tokens.includes('rainviewer')) {
      result.precipSource = 'rainviewer';
      result.showRadarOverlay = true;
    } else if (tokens.includes('radar') || tokens.includes('goes') || tokens.includes('rain')) {
      result.precipSource = 'goes19';
      result.showRadarOverlay = true;
    } else if (tokens.includes('noradar')) {
      result.showRadarOverlay = false;
    }

    if (tokens.includes('glm') || tokens.includes('rayos')) result.showLightningOverlay = true;
    if (tokens.includes('wind') || tokens.includes('viento')) result.showWindOverlay = true;
    if (tokens.includes('nowind')) result.showWindOverlay = false;
    if (tokens.includes('cb')) result.colorblindSafe = true;
  }

  const tRaw = params.get('t');
  if (tRaw) {
    const cleanT = tRaw.trim().toLowerCase();
    if (cleanT === 'live' || cleanT === '0') {
      result.forecastHourOffset = 0;
    } else {
      const m = cleanT.match(/^\+?(\d{1,2})h?$/);
      if (m) {
        const hrs = Number(m[1]);
        if (hrs >= 0 && hrs <= 12) result.forecastHourOffset = hrs;
      }
    }
  }

  return result;
}

export function serializeRadarUrlState(baseSearch: string, state: RadarUrlState): string {
  const params = new URLSearchParams(baseSearch);
  params.set('lat', state.lat.toFixed(3));
  params.set('lon', state.lon.toFixed(3));
  params.set('z', String(Math.round(state.z)));

  const layerParts: string[] = [state.satelliteProduct];
  if (state.showRadarOverlay) {
    layerParts.push(state.precipSource === 'rainviewer' ? 'rv' : 'goes');
  } else {
    layerParts.push('noradar');
  }
  if (state.showLightningOverlay) layerParts.push('glm');
  layerParts.push(state.showWindOverlay ? 'wind' : 'nowind');
  if (state.colorblindSafe) layerParts.push('cb');

  params.set('layer', layerParts.join('+'));
  params.set('t', state.forecastHourOffset > 0 ? `+${state.forecastHourOffset}h` : 'live');
  return `?${params.toString()}`;
}

export function buildRegionalAriaSummary(
  departments: readonly DepartmentWeather[],
  focus: SatelliteMetricFocus,
  forecastHourOffset: number
): string {
  if (departments.length === 0) {
    return 'Cargando telemetría meteorológica nacional de Paraguay.';
  }

  const chacoIds = new Set(['alto_paraguay', 'boqueron', 'presidente_hayes']);
  const northEastIds = new Set(['concepcion', 'amambay', 'san_pedro', 'canindeyu', 'alto_parana']);

  const summarizeRegion = (name: string, list: DepartmentWeather[]): string => {
    if (list.length === 0) return '';
    const extremeOrDanger = list.filter(
      (d) => d.overallSeverity === 'extremo' || d.overallSeverity === 'peligro'
    );
    const maxRain = list.reduce((m, d) => Math.max(m, d.precipitation ?? 0), 0);
    const maxGust = list.reduce((m, d) => Math.max(m, d.windGusts ?? 0), 0);
    const temps = list.map((d) => d.temperature).filter((t): t is number => t !== null);
    const avgTemp = temps.length > 0 ? Math.round(temps.reduce((a, b) => a + b, 0) / temps.length) : null;
    const parts: string[] = [`${name}:`];
    if (avgTemp !== null) parts.push(`${avgTemp}°C promedio`);
    if (maxRain >= 0.4) parts.push(`lluvia hasta ${maxRain.toFixed(1)} mm/h`);
    if (maxGust >= 35) parts.push(`ráfagas hasta ${Math.round(maxGust)} km/h`);
    if (extremeOrDanger.length > 0) {
      parts.push(`avisos en ${extremeOrDanger.map((d) => d.department.name).join(', ')}`);
    } else {
      parts.push('sin avisos severos');
    }
    return parts.join(' ');
  };

  const chaco = departments.filter((d) => chacoIds.has(d.department.id));
  const northEast = departments.filter((d) => northEastIds.has(d.department.id));
  const centralSouth = departments.filter(
    (d) => !chacoIds.has(d.department.id) && !northEastIds.has(d.department.id)
  );

  const modeLabel =
    forecastHourOffset > 0 ? `Proyección modelo Open-Meteo +${forecastHourOffset}h.` : 'Vista en vivo.';
  const focusNote = focus === 'resumen' ? '' : ` Foco ${focus.replace('_', ' ')}.`;
  return `${modeLabel}${focusNote} ${[
    summarizeRegion('Chaco', chaco),
    summarizeRegion('Norte y Este', northEast),
    summarizeRegion('Centro y Sur', centralSouth),
  ]
    .filter(Boolean)
    .join('. ')}.`;
}
