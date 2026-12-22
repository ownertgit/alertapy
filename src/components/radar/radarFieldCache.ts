import {
  colorForRadarValue,
  getNormalizedMetric,
  interpolateFieldAtLatLon,
} from './radarFieldMath';
import {
  computeFieldPixels,
  quantizeZoneValue,
  type ComputeFieldPixelsParams,
  type FieldWorkerMessage,
  type FieldWorkerResponse,
} from './radarFieldComputation';

const MAX_CACHE_ENTRIES = 32;

/**
 * Caché LRU de buffers calculados de píxeles para grilla de radar/modelo.
 */
class FieldLruCache {
  private cache = new Map<string, Uint8ClampedArray>();

  public get(key: string): Uint8ClampedArray | null {
    const val = this.cache.get(key);
    if (!val) return null;
    // Mover al final para mantener orden LRU
    this.cache.delete(key);
    this.cache.set(key, val);
    return val;
  }

  public set(key: string, buffer: Uint8ClampedArray): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }
    this.cache.set(key, buffer);
  }

  public clear(): void {
    this.cache.clear();
  }

  public size(): number {
    return this.cache.size;
  }
}

export const radarFieldLru = new FieldLruCache();

export interface CacheKeyParams {
  hourOffset: number;
  focus: string;
  rainThreshold: number;
  windThreshold: number;
  heatThreshold: number;
  uvThreshold: number;
  aqiThreshold: number;
  colorblindSafe: boolean;
  satelliteProduct: string;
  radarOn: boolean;
  gridW: number;
  gridH: number;
  zoom: number;
  centerLat: number;
  centerLon: number;
  deptsCount: number;
  deptSignature?: string;
}

export function buildFieldCacheKey(p: CacheKeyParams): string {
  const cLat = Math.round(p.centerLat * 100) / 100;
  const cLon = Math.round(p.centerLon * 100) / 100;
  const sig = p.deptSignature ?? `${p.deptsCount}`;
  return [
    p.hourOffset,
    p.focus,
    p.rainThreshold,
    p.windThreshold,
    p.heatThreshold,
    p.uvThreshold,
    p.aqiThreshold,
    p.colorblindSafe ? 1 : 0,
    p.satelliteProduct,
    p.radarOn ? 1 : 0,
    p.gridW,
    p.gridH,
    p.zoom,
    cLat,
    cLon,
    sig,
  ].join(':');
}

/**
 * Gestor del Web Worker para cómputo de grilla fuera del hilo principal.
 * Con fallback automático a ejecución síncrona si el entorno no soporta Workers.
 */
class FieldWorkerManager {
  private worker: Worker | null = null;
  private workerFailed = false;
  private reqIdCounter = 0;
  private pendingResolvers = new Map<
    number,
    {
      resolve: (data: Uint8ClampedArray) => void;
      reject: (err: Error) => void;
      cacheKey?: string;
    }
  >();

  private buildWorkerScript(): string {
    return `
      ${getNormalizedMetric.toString()}
      ${interpolateFieldAtLatLon.toString()}
      ${colorForRadarValue.toString()}
      ${quantizeZoneValue.toString()}
      ${computeFieldPixels.toString()}

      self.onmessage = function(e) {
        var id = e.data.id;
        var params = e.data.params;
        try {
          var buffer = computeFieldPixels(params);
          self.postMessage({ id: id, ok: true, buffer: buffer }, [buffer.buffer]);
        } catch (err) {
          self.postMessage({ id: id, ok: false, error: err ? (err.message || String(err)) : 'Worker error' });
        }
      };
    `;
  }

  private initWorker(): Worker | null {
    if (this.workerFailed) return null;
    if (this.worker) return this.worker;
    if (
      typeof window === 'undefined' ||
      typeof window.Worker === 'undefined' ||
      typeof window.Blob === 'undefined' ||
      typeof window.URL === 'undefined'
    ) {
      this.workerFailed = true;
      return null;
    }

    try {
      const script = this.buildWorkerScript();
      const blob = new Blob([script], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const w = new Worker(blobUrl);
      URL.revokeObjectURL(blobUrl);

      w.onmessage = (e: MessageEvent<FieldWorkerResponse>) => {
        const { id, ok, buffer, error } = e.data;
        const entry = this.pendingResolvers.get(id);
        if (!entry) return;
        this.pendingResolvers.delete(id);

        if (ok && buffer) {
          if (entry.cacheKey) {
            radarFieldLru.set(entry.cacheKey, buffer);
          }
          entry.resolve(buffer);
        } else {
          entry.reject(new Error(error || 'Worker computation error'));
        }
      };

      w.onerror = () => {
        this.workerFailed = true;
        this.terminate(new Error('Radar field worker failed or was blocked by CSP'));
      };

      this.worker = w;
      return this.worker;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  public terminate(reason?: Error): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    const err = reason ?? new Error('Radar field worker terminated');
    for (const entry of this.pendingResolvers.values()) {
      entry.reject(err);
    }
    this.pendingResolvers.clear();
  }

  /**
   * Ejecuta el cómputo de píxeles:
   * 1. Revisa caché (0 ms).
   * 2. Si no está en caché, usa Web Worker.
   * 3. Si Worker no está disponible, calcula en hilo principal con fallback síncrono.
   */
  public async compute(
    params: ComputeFieldPixelsParams,
    cacheKey?: string
  ): Promise<Uint8ClampedArray> {
    if (cacheKey) {
      const cached = radarFieldLru.get(cacheKey);
      if (cached) return cached;
    }

    const w = this.initWorker();
    if (!w) {
      const result = computeFieldPixels(params);
      if (cacheKey) radarFieldLru.set(cacheKey, result);
      return result;
    }

    const id = ++this.reqIdCounter;
    return new Promise<Uint8ClampedArray>((resolve, reject) => {
      this.pendingResolvers.set(id, { resolve, reject, cacheKey });
      const msg: FieldWorkerMessage = { id, params };
      w.postMessage(msg);
    });
  }

  /**
   * Cómputo síncrono directo garantizado (utilizado en testing y renderizado crítico inmediato).
   */
  public computeSync(
    params: ComputeFieldPixelsParams,
    cacheKey?: string
  ): Uint8ClampedArray {
    if (cacheKey) {
      const cached = radarFieldLru.get(cacheKey);
      if (cached) return cached;
    }
    const result = computeFieldPixels(params);
    if (cacheKey) radarFieldLru.set(cacheKey, result);
    return result;
  }
}

export const fieldWorkerManager = new FieldWorkerManager();
