import L from 'leaflet';
import type { DepartmentWeather } from '../../services/weatherService';
import type { SatelliteMetricFocus, SatelliteProduct } from './radarTypes';
import {
  colorForRadarValue,
  getNormalizedMetric,
  interpolateFieldAtLatLon,
} from './radarFieldMath';

export { colorForRadarValue, getNormalizedMetric, interpolateFieldAtLatLon };

export interface DrawFieldParams {
  map: L.Map;
  canvas: HTMLCanvasElement;
  offscreen: HTMLCanvasElement;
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
  suppressLiveRainWash?: boolean;
}

export function drawRadarFieldCanvas({
  map,
  canvas,
  offscreen,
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
  suppressLiveRainWash = false,
}: DrawFieldParams): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const container = map.getContainer();
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w === 0 || h === 0) return;

  const topLeft = map.containerPointToLayerPoint([0, 0]);
  L.DomUtil.setPosition(canvas, topLeft);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if ((hourOffset === 0 && focus === 'resumen' && (!radarOn || suppressLiveRainWash)) || depts.length === 0) return;

  const gridW = 112;
  const gridH = Math.max(66, Math.round((h / w) * gridW));
  offscreen.width = gridW;
  offscreen.height = gridH;
  const offCtx = offscreen.getContext('2d');
  if (!offCtx) return;

  const imgData = offCtx.createImageData(gridW, gridH);
  const data = imgData.data;

  for (let gy = 0; gy < gridH; gy++) {
    const py = ((gy + 0.5) / gridH) * h;
    for (let gx = 0; gx < gridW; gx++) {
      const px = ((gx + 0.5) / gridW) * w;
      const ll = map.containerPointToLatLng([px, py]);
      const f = interpolateFieldAtLatLon(
        ll.lat,
        ll.lng,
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
        if (irWeight >= 0.08) {
          const coldTopBoost = Math.min(1, f.cloudHigh / 100 + f.stormCloud * 0.65);
          if (satelliteProduct === 'infrared_color' && coldTopBoost >= 0.68) {
            const t = Math.min(1, (coldTopBoost - 0.68) / 0.32);
            if (t < 0.45) {
              outR = Math.round(56 + (t / 0.45) * 199);
              outG = 215;
              outB = Math.round(248 - (t / 0.45) * 200);
            } else {
              const t2 = (t - 0.45) / 0.55;
              outR = 255;
              outG = Math.round(215 - t2 * 165);
              outB = Math.round(48 - t2 * 28);
            }
            outA = Math.min(0.88, 0.56 + t * 0.32) * f.fade;
          } else {
            const lum = Math.round(145 + coldTopBoost * 106);
            outR = lum;
            outG = Math.min(255, lum + 3);
            outB = Math.min(255, lum + 8);
            outA = Math.min(0.84, irWeight * (0.48 + coldTopBoost * 0.36)) * f.fade;
          }
        }
      }

      if (radarOn || focus !== 'resumen') {
        const color = colorForRadarValue(f.value);
        if (color) {
          const fgA = (color[3] / 255) * f.fade * (hourOffset === 0 ? (focus === 'resumen' ? 0.72 : 0.75) : 0.85);
          const combinedA = fgA + outA * (1 - fgA);
          if (combinedA > 0.005) {
            outR = (color[0] * fgA + outR * outA * (1 - fgA)) / combinedA;
            outG = (color[1] * fgA + outG * outA * (1 - fgA)) / combinedA;
            outB = (color[2] * fgA + outB * outA * (1 - fgA)) / combinedA;
            outA = combinedA;
          }
        }
      }

      const idx = (gy * gridW + gx) * 4;
      data[idx] = Math.round(outR);
      data[idx + 1] = Math.round(outG);
      data[idx + 2] = Math.round(outB);
      data[idx + 3] = Math.round(Math.min(1, outA) * 255);
    }
  }

  offCtx.putImageData(imgData, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(offscreen, 0, 0, w, h);
  ctx.restore();
}
