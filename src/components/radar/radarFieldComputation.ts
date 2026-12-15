import type { DepartmentWeather } from '../../services/weatherTypes';
import { colorForRadarValue, interpolateFieldAtLatLon } from './radarFieldMath';
import type { SatelliteMetricFocus, SatelliteProduct } from './radarTypes';

export interface ComputeFieldPixelsParams {
  gridW: number;
  gridH: number;
  w: number;
  h: number;
  samplePoints: Array<{ lat: number; lng: number }>;
  depts: DepartmentWeather[];
  hourOffset: number;
  focus: SatelliteMetricFocus;
  radarOn: boolean;
  satelliteProduct: SatelliteProduct;
  rainThreshold: number;
  windThreshold: number;
  heatThreshold: number;
  uvThreshold: number;
  aqiThreshold: number;
  colorblindSafe?: boolean;
}

export interface FieldWorkerMessage {
  id: number;
  params: ComputeFieldPixelsParams;
}

export interface FieldWorkerResponse {
  id: number;
  ok: boolean;
  buffer?: Uint8ClampedArray;
  error?: string;
}

export function quantizeZoneValue(v: number): number {
  if (v >= 0.72) return 0.85;
  if (v >= 0.45) return 0.56;
  if (v >= 0.20) return 0.30;
  return 0;
}

/**
 * Cálculo continuo puro de píxeles RGBA para la grilla interpolada del radar / modelo.
 * Totalmente desacoplado del DOM y de Leaflet para ejecutarse indistintamente en
 * Web Worker o hilo principal.
 */
export function computeFieldPixels(params: ComputeFieldPixelsParams): Uint8ClampedArray {
  const {
    gridW,
    gridH,
    samplePoints,
    depts,
    hourOffset,
    focus,
    radarOn,
    satelliteProduct,
    rainThreshold,
    windThreshold,
    heatThreshold,
    uvThreshold,
    aqiThreshold,
    colorblindSafe = false,
  } = params;

  const totalPixels = gridW * gridH;
  const data = new Uint8ClampedArray(totalPixels * 4);

  const isModelView = hourOffset > 0 || focus !== 'resumen';
  if (!isModelView || depts.length === 0 || samplePoints.length < totalPixels) {
    return data;
  }

  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      const idxCoord = gy * gridW + gx;
      const pt = samplePoints[idxCoord];
      if (!pt) continue;

      const f = interpolateFieldAtLatLon(
        pt.lat,
        pt.lng,
        depts,
        focus,
        rainThreshold,
        windThreshold,
        heatThreshold,
        uvThreshold,
        aqiThreshold
      );

      if (f.fade <= 0.02) continue;

      let outR = 0;
      let outG = 0;
      let outB = 0;
      let outA = 0;

      if (hourOffset > 0) {
        const irWeight = Math.min(
          1,
          Math.max(f.cloudHigh * 0.0095, f.cloudMid * 0.0062, f.cloudLow * 0.0034, f.cloud * 0.0048)
        );
        if (irWeight >= 0.14) {
          const coldTopBoost = Math.min(1, f.cloudHigh / 100 + f.stormCloud * 0.65);
          if (
            (satelliteProduct === 'infrared_color' || satelliteProduct === 'cloud_top') &&
            coldTopBoost >= 0.68
          ) {
            const t = Math.min(1, (coldTopBoost - 0.68) / 0.32);
            outR = 250;
            outG = Math.round(204 - t * 130);
            outB = Math.round(52 - t * 24);
            outA = Math.min(0.62, 0.36 + t * 0.24) * f.fade;
          } else {
            const lum = Math.round(145 + coldTopBoost * 95);
            outR = lum;
            outG = Math.min(248, lum + 3);
            outB = Math.min(255, lum + 10);
            outA = Math.min(0.56, irWeight * (0.34 + coldTopBoost * 0.22)) * f.fade;
          }
        }
      }

      if (radarOn || focus !== 'resumen') {
        const qVal = quantizeZoneValue(f.value);
        const color = qVal > 0 ? colorForRadarValue(qVal, colorblindSafe) : null;
        if (color) {
          const fgA = (color[3] / 255) * f.fade * (hourOffset === 0 ? 0.56 : 0.64);
          const combinedA = fgA + outA * (1 - fgA);
          if (combinedA > 0.005) {
            outR = (color[0] * fgA + outR * outA * (1 - fgA)) / combinedA;
            outG = (color[1] * fgA + outG * outA * (1 - fgA)) / combinedA;
            outB = (color[2] * fgA + outB * outA * (1 - fgA)) / combinedA;
            outA = combinedA;
          }
        }
      }

      const byteIdx = idxCoord * 4;
      data[byteIdx] = Math.round(outR);
      data[byteIdx + 1] = Math.round(outG);
      data[byteIdx + 2] = Math.round(outB);
      data[byteIdx + 3] = Math.round(Math.min(1, outA) * 255);
    }
  }

  return data;
}
