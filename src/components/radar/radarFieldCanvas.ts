import L from 'leaflet';
import type { DepartmentWeather } from '../../services/weatherTypes';
import type { SatelliteMetricFocus, SatelliteProduct } from './radarTypes';
import {
  colorForRadarValue,
  getNormalizedMetric,
  interpolateFieldAtLatLon,
} from './radarFieldMath';
import {
  buildFieldCacheKey,
  fieldWorkerManager,
  radarFieldLru,
} from './radarFieldCache';
import { quantizeZoneValue } from './radarFieldComputation';

export {
  colorForRadarValue,
  getNormalizedMetric,
  interpolateFieldAtLatLon,
  quantizeZoneValue,
  buildFieldCacheKey,
  radarFieldLru,
  fieldWorkerManager,
};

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
  colorblindSafe?: boolean;
  modelOpacity?: number;
}

let activeFieldRenderId = 0;

function paintFieldBuffer(
  buffer: Uint8ClampedArray,
  gridW: number,
  gridH: number,
  w: number,
  h: number,
  offscreen: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  modelOpacity: number
): void {
  offscreen.width = gridW;
  offscreen.height = gridH;
  const offCtx = offscreen.getContext('2d');
  if (!offCtx) return;

  const imgData = new ImageData(new Uint8ClampedArray(buffer), gridW, gridH);
  offCtx.putImageData(imgData, 0, 0);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, modelOpacity));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(offscreen, 0, 0, w, h);

  // Trama diagonal 45° exclusiva para zonas de modelo Open-Meteo (nunca confundible con ecos Doppler)
  const patCanvas = document.createElement('canvas');
  patCanvas.width = 10;
  patCanvas.height = 10;
  const pCtx = patCanvas.getContext('2d');
  if (pCtx) {
    pCtx.strokeStyle = 'rgba(7, 11, 18, 0.55)';
    pCtx.lineWidth = 2;
    pCtx.beginPath();
    pCtx.moveTo(-2, 10);
    pCtx.lineTo(10, -2);
    pCtx.moveTo(0, 12);
    pCtx.lineTo(12, 0);
    pCtx.stroke();
    const pattern = ctx.createPattern(patCanvas, 'repeat');
    if (pattern) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
    }
  }
  ctx.restore();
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
  colorblindSafe = false,
  modelOpacity = 0.9,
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

  // Honestidad de datos (Fase 3): en modo En Vivo General nunca dibujamos interpolación IDW como eco de radar.
  // Únicamente renderizamos zonas estimadas Open-Meteo en pronóstico (+12h) o focos específicos (Calor, Aire, Ciclón, etc.).
  const isModelView = hourOffset > 0 || focus !== 'resumen';
  if (!isModelView || depts.length === 0) return;

  const gridW = 112;
  const gridH = Math.max(66, Math.round((h / w) * gridW));

  const center = map.getCenter();
  const deptSig = depts.length > 0 ? `${depts[0]?.temperature}:${depts[0]?.precipitation}` : 'empty';
  const cacheKey = buildFieldCacheKey({
    hourOffset,
    focus,
    rainThreshold,
    windThreshold,
    heatThreshold,
    uvThreshold,
    aqiThreshold,
    colorblindSafe,
    satelliteProduct,
    radarOn,
    gridW,
    gridH,
    zoom: map.getZoom(),
    centerLat: center.lat,
    centerLon: center.lng,
    deptsCount: depts.length,
    deptSignature: deptSig,
  });

  const cachedBuffer = radarFieldLru.get(cacheKey);
  if (cachedBuffer) {
    paintFieldBuffer(cachedBuffer, gridW, gridH, w, h, offscreen, ctx, modelOpacity);
    return;
  }

  const samplePoints: Array<{ lat: number; lng: number }> = [];
  for (let gy = 0; gy < gridH; gy++) {
    const py = ((gy + 0.5) / gridH) * h;
    for (let gx = 0; gx < gridW; gx++) {
      const px = ((gx + 0.5) / gridW) * w;
      const ll = map.containerPointToLatLng([px, py]);
      samplePoints.push({ lat: ll.lat, lng: ll.lng });
    }
  }

  const computeParams = {
    gridW,
    gridH,
    w,
    h,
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
    colorblindSafe,
  };

  const renderId = ++activeFieldRenderId;

  // Si estamos en entorno de prueba o navegador rápido, compute() delega a Web Worker
  // o fallback síncrono y guarda en caché LRU para los siguientes cuadros (0 ms).
  void fieldWorkerManager
    .compute(computeParams, cacheKey)
    .then((buffer) => {
      if (renderId !== activeFieldRenderId) return;
      paintFieldBuffer(buffer, gridW, gridH, w, h, offscreen, ctx, modelOpacity);
    })
    .catch(() => {
      // Fallback síncrono directo si el worker reporta excepción
      const fallbackBuffer = fieldWorkerManager.computeSync(computeParams, cacheKey);
      if (renderId === activeFieldRenderId) {
        paintFieldBuffer(fallbackBuffer, gridW, gridH, w, h, offscreen, ctx, modelOpacity);
      }
    });
}
