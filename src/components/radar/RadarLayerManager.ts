import L from 'leaflet';
import type { RainViewerData } from '../../services/weatherTypes';
import { createGoesRadarGridLayer } from './goesRadarGridLayer';
import {
  computeBackoffMs,
  isParaguayChacoLikelyUncoveredByDoppler,
  latLonToTilePixel,
  type LayerHealthStatus,
  type UnifiedTimelineFrame,
} from './radarLayerState';
import { TRANSPARENT_TILE, type SatelliteProduct } from './radarTypes';

interface PooledTileEntry {
  key: string;
  layer: L.TileLayer;
  status: LayerHealthStatus;
  loadedTiles: number;
  erroredTiles: number;
}

interface PooledGridEntry {
  key: string;
  layer: L.GridLayer;
  status: LayerHealthStatus;
  hasData: boolean;
}

export interface RadarLayerHealthSnapshot {
  satellite: LayerHealthStatus;
  goesRadar: LayerHealthStatus;
  rainviewer: LayerHealthStatus;
}

const MAX_AUTO_RETRIES = 3;
const RV_PRELOAD_STAGGER_MS = 240;
const PARAGUAY_RV_BOUNDS = L.latLngBounds([-28.5, -63.5], [-18.5, -53.5]);

function buildRealEarthTileUrl(product: SatelliteProduct, time: string | null, cacheBucket: number): string {
  const prodId =
    product === 'infrared'
      ? 'G19-ABI-FD-BAND13'
      : product === 'infrared_color'
      ? 'G19-ABI-FD-BAND13-GRAD'
      : 'G19-ABI-FD-geo-color';
  const query = time ? `time=${encodeURIComponent(time)}` : `v=${cacheBucket}`;
  return `https://realearth.ssec.wisc.edu/tiles/${prodId}/{z}/{x}/{y}.png?${query}`;
}

export class RadarLayerManager {
  private map: L.Map;
  private satPool = new Map<string, PooledTileEntry>();
  private goesPool = new Map<string, PooledGridEntry>();
  private rvPool = new Map<string, PooledTileEntry>();
  private rvCoverageLayer: L.TileLayer | null = null;
  private activeSatProduct: SatelliteProduct | null = null;
  private activeRvHost: string | null = null;
  private coverageTileCache = new Map<string, Uint8ClampedArray | null>();
  private rvPreloadTimer: number | null = null;
  private backoffTimers = new Map<string, number>();
  private retryAttempts = new Map<string, number>();
  private onHealthChange?: (snapshot: RadarLayerHealthSnapshot) => void;
  private currentHealth: RadarLayerHealthSnapshot = {
    satellite: 'idle',
    goesRadar: 'idle',
    rainviewer: 'idle',
  };
  private destroyed = false;

  constructor(map: L.Map, onHealthChange?: (snapshot: RadarLayerHealthSnapshot) => void) {
    this.map = map;
    this.onHealthChange = onHealthChange;
  }

  private emitHealth(patch: Partial<RadarLayerHealthSnapshot>): void {
    if (this.destroyed) return;
    const next: RadarLayerHealthSnapshot = { ...this.currentHealth, ...patch };
    if (
      next.satellite === this.currentHealth.satellite &&
      next.goesRadar === this.currentHealth.goesRadar &&
      next.rainviewer === this.currentHealth.rainviewer
    ) {
      return;
    }
    this.currentHealth = next;
    this.onHealthChange?.(next);
  }

  private clearBackoff(kind: string): void {
    const timer = this.backoffTimers.get(kind);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.backoffTimers.delete(kind);
    }
  }

  private scheduleRetry(kind: string, action: () => void): void {
    if (this.destroyed) return;
    const attempt = this.retryAttempts.get(kind) ?? 0;
    if (attempt >= MAX_AUTO_RETRIES) return;
    this.clearBackoff(kind);
    const delayMs = computeBackoffMs(attempt);
    this.retryAttempts.set(kind, attempt + 1);
    const timer = window.setTimeout(() => {
      this.backoffTimers.delete(kind);
      if (!this.destroyed) action();
    }, delayMs);
    this.backoffTimers.set(kind, timer);
  }

  private clearSatPool(): void {
    for (const entry of this.satPool.values()) {
      this.map.removeLayer(entry.layer);
    }
    this.satPool.clear();
  }

  private clearGoesPool(): void {
    for (const entry of this.goesPool.values()) {
      this.map.removeLayer(entry.layer);
    }
    this.goesPool.clear();
  }

  private clearRvPreloadTimer(): void {
    if (this.rvPreloadTimer !== null) {
      window.clearTimeout(this.rvPreloadTimer);
      this.rvPreloadTimer = null;
    }
  }

  private clearRvPool(): void {
    this.clearRvPreloadTimer();
    for (const entry of this.rvPool.values()) {
      this.map.removeLayer(entry.layer);
    }
    this.rvPool.clear();
  }

  private ensureSatTileEntry(
    key: string,
    product: SatelliteProduct,
    time: string | null,
    cacheBucket: number,
    initialOpacity: number
  ): PooledTileEntry {
    const existing = this.satPool.get(key);
    if (existing) return existing;

    const url = buildRealEarthTileUrl(product, time, cacheBucket);
    const layer = L.tileLayer(url, {
      pane: 'satIrPane',
      maxNativeZoom: 7,
      maxZoom: 14,
      opacity: initialOpacity,
      errorTileUrl: TRANSPARENT_TILE,
    });

    const entry: PooledTileEntry = {
      key,
      layer,
      status: 'loading',
      loadedTiles: 0,
      erroredTiles: 0,
    };

    layer.on('tileload', () => {
      entry.loadedTiles += 1;
      entry.status = 'ok';
      this.retryAttempts.set('satellite', 0);
      this.clearBackoff('satellite');
      if (this.satPool.get(key) === entry) {
        this.emitHealth({ satellite: 'ok' });
      }
    });

    layer.on('tileerror', () => {
      entry.erroredTiles += 1;
      if (entry.loadedTiles === 0 && entry.erroredTiles >= 3) {
        entry.status = 'error';
        this.emitHealth({ satellite: 'error' });
        this.scheduleRetry('satellite', () => {
          if (this.satPool.get(key) === entry) {
            this.map.removeLayer(entry.layer);
            this.satPool.delete(key);
            this.ensureSatTileEntry(key, product, time, cacheBucket, layer.options.opacity ?? 0);
          }
        });
      }
    });

    layer.addTo(this.map);
    this.satPool.set(key, entry);
    return entry;
  }

  /**
   * Precarga todos los cuadros del satélite en `satIrPane` y alterna únicamente
   * la opacidad. En modo +12h (`visible = false`), oculta sin destruir capas.
   */
  public syncSatellitePool(params: {
    product: SatelliteProduct;
    frames: UnifiedTimelineFrame[];
    activeIndex: number;
    cacheBucket: number;
    visible: boolean;
  }): void {
    const { product, frames, activeIndex, cacheBucket, visible } = params;

    if (this.activeSatProduct !== product) {
      this.clearSatPool();
      this.activeSatProduct = product;
    }

    const satPane = this.map.getPane('satIrPane');
    if (satPane) {
      satPane.style.mixBlendMode = product === 'geocolor' ? 'normal' : 'screen';
      satPane.style.filter =
        product === 'infrared'
          ? 'brightness(1.16) contrast(2.35)'
          : product === 'infrared_color'
          ? 'brightness(0.78) contrast(2.15)'
          : 'none';
    }

    const targetOpacity = product === 'geocolor' ? 0.9 : 1;

    if (frames.length === 0) {
      const fallbackKey = `${product}:bucket:${cacheBucket}`;
      for (const [k, entry] of this.satPool.entries()) {
        if (k !== fallbackKey) {
          this.map.removeLayer(entry.layer);
          this.satPool.delete(k);
        }
      }
      const entry = this.ensureSatTileEntry(
        fallbackKey,
        product,
        null,
        cacheBucket,
        visible ? targetOpacity : 0
      );
      entry.layer.setOpacity(visible ? targetOpacity : 0);
      this.emitHealth({ satellite: visible ? entry.status : 'idle' });
      return;
    }

    const getTime = (f: UnifiedTimelineFrame): string =>
      product === 'infrared'
        ? f.band13Time
        : product === 'infrared_color'
        ? f.band13GradTime
        : f.geoColorTime;

    const clampedIdx = Math.min(Math.max(0, activeIndex), frames.length - 1);
    const activeKey = `${product}:${getTime(frames[clampedIdx])}`;
    const desiredKeys = new Set(frames.map((f) => `${product}:${getTime(f)}`));

    for (const [k, entry] of this.satPool.entries()) {
      if (!desiredKeys.has(k)) {
        this.map.removeLayer(entry.layer);
        this.satPool.delete(k);
      }
    }

    // Prioridad 1: garantizar el cuadro activo inmediatamente
    const activeFrame = frames[clampedIdx];
    const activeEntry = this.ensureSatTileEntry(
      activeKey,
      product,
      getTime(activeFrame),
      cacheBucket,
      visible ? targetOpacity : 0
    );

    // Prioridad 2: precargar resto de cuadros del loop de 2 h con opacidad 0
    for (let i = 0; i < frames.length; i++) {
      if (i === clampedIdx) continue;
      const t = getTime(frames[i]);
      this.ensureSatTileEntry(`${product}:${t}`, product, t, cacheBucket, 0);
    }

    // Alternar solo opacidad sobre capas existentes (cero parpadeo)
    for (const [k, entry] of this.satPool.entries()) {
      entry.layer.setOpacity(visible && k === activeKey ? targetOpacity : 0);
    }

    this.emitHealth({ satellite: visible ? activeEntry.status : 'idle' });
  }

  private ensureGoesGridEntry(
    frame: UnifiedTimelineFrame,
    initialOpacity: number
  ): PooledGridEntry {
    const key = `${frame.errTime}|${frame.band13Time}`;
    const existing = this.goesPool.get(key);
    if (existing) return existing;

    const entry: PooledGridEntry = {
      key,
      status: 'loading',
      hasData: true,
      layer: null as unknown as L.GridLayer,
    };

    const layer = createGoesRadarGridLayer({
      pane: 'radarPane',
      opacity: initialOpacity,
      errTime: frame.errTime,
      band13Time: frame.band13Time,
      onStatus: (hasData) => {
        entry.hasData = hasData;
        entry.status = hasData ? 'ok' : 'error';
        if (hasData) {
          this.retryAttempts.set('goesRadar', 0);
          this.clearBackoff('goesRadar');
        }
        if (this.goesPool.get(key) === entry) {
          this.emitHealth({ goesRadar: entry.status });
        }
      },
    });

    layer.on('load', () => {
      if (entry.hasData) {
        entry.status = 'ok';
        this.emitHealth({ goesRadar: 'ok' });
      }
    });

    entry.layer = layer;
    layer.addTo(this.map);
    this.goesPool.set(key, entry);
    return entry;
  }

  /**
   * Precarga todos los cuadros GOES-19 (NOAA-ERR + Banda 13) y alterna únicamente opacidad.
   */
  public syncGoesRadarPool(params: {
    frames: UnifiedTimelineFrame[];
    activeIndex: number;
    visible: boolean;
  }): void {
    const { frames, activeIndex, visible } = params;

    if (frames.length === 0) {
      for (const entry of this.goesPool.values()) {
        entry.layer.setOpacity(0);
      }
      this.emitHealth({ goesRadar: visible ? 'error' : 'idle' });
      return;
    }

    const desiredKeys = new Set(frames.map((f) => `${f.errTime}|${f.band13Time}`));
    for (const [k, entry] of this.goesPool.entries()) {
      if (!desiredKeys.has(k)) {
        this.map.removeLayer(entry.layer);
        this.goesPool.delete(k);
      }
    }

    const clampedIdx = Math.min(Math.max(0, activeIndex), frames.length - 1);
    const activeFrame = frames[clampedIdx];
    const activeKey = `${activeFrame.errTime}|${activeFrame.band13Time}`;

    const activeEntry = this.ensureGoesGridEntry(activeFrame, visible ? 0.86 : 0);
    for (let i = 0; i < frames.length; i++) {
      if (i === clampedIdx) continue;
      this.ensureGoesGridEntry(frames[i], 0);
    }

    for (const [k, entry] of this.goesPool.entries()) {
      entry.layer.setOpacity(visible && k === activeKey ? 0.86 : 0);
    }

    this.emitHealth({ goesRadar: visible ? activeEntry.status : 'idle' });
  }

  private ensureCoverageMaskLayer(): L.TileLayer {
    if (!this.rvCoverageLayer) {
      this.rvCoverageLayer = L.tileLayer(
        'https://tilecache.rainviewer.com/v2/coverage/0/512/{z}/{x}/{y}/0/0_0.png',
        {
          pane: 'radarMaskPane',
          tileSize: 512,
          zoomOffset: -1,
          maxNativeZoom: 8,
          maxZoom: 14,
          keepBuffer: 0,
          bounds: PARAGUAY_RV_BOUNDS,
          opacity: 0,
          errorTileUrl: TRANSPARENT_TILE,
        }
      ).addTo(this.map);
    }
    return this.rvCoverageLayer;
  }

  private ensureRvTileEntry(host: string, path: string, initialOpacity: number): PooledTileEntry {
    const existing = this.rvPool.get(path);
    if (existing) return existing;

    // Esquema oficial vigente desde 01-ene-2026: 2 (Universal Blue), 512px + bounds Paraguay (1/4 de requests)
    const url = `${host}${path}/512/{z}/{x}/{y}/2/1_1.png`;
    const layer = L.tileLayer(url, {
      pane: 'radarPane',
      tileSize: 512,
      zoomOffset: -1,
      opacity: initialOpacity,
      maxNativeZoom: 8,
      maxZoom: 14,
      keepBuffer: 0,
      bounds: PARAGUAY_RV_BOUNDS,
      errorTileUrl: TRANSPARENT_TILE,
    });

    const entry: PooledTileEntry = {
      key: path,
      layer,
      status: 'loading',
      loadedTiles: 0,
      erroredTiles: 0,
    };

    layer.on('tileload', () => {
      entry.loadedTiles += 1;
      if (entry.status !== 'no_coverage') {
        entry.status = 'ok';
      }
      this.retryAttempts.set('rainviewer', 0);
      this.clearBackoff('rainviewer');
      if (this.rvPool.get(path) === entry && this.currentHealth.rainviewer !== 'no_coverage') {
        this.emitHealth({ rainviewer: 'ok' });
      }
    });

    layer.on('tileerror', () => {
      entry.erroredTiles += 1;
      if (entry.loadedTiles === 0 && entry.erroredTiles >= 3) {
        this.clearRvPreloadTimer();
        entry.status = 'error';
        this.emitHealth({ rainviewer: 'error' });
        this.scheduleRetry('rainviewer', () => {
          if (this.rvPool.get(path) === entry) {
            this.map.removeLayer(entry.layer);
            this.rvPool.delete(path);
            this.ensureRvTileEntry(host, path, layer.options.opacity ?? 0);
          }
        });
      }
    });

    layer.addTo(this.map);
    this.rvPool.set(path, entry);
    return entry;
  }

  private scheduleRvPreloadQueue(host: string, pendingPaths: string[]): void {
    this.clearRvPreloadTimer();
    if (this.destroyed || pendingPaths.length === 0) return;
    const [nextPath, ...rest] = pendingPaths;
    this.rvPreloadTimer = window.setTimeout(() => {
      this.rvPreloadTimer = null;
      if (this.destroyed || this.activeRvHost !== host) return;
      if (this.currentHealth.rainviewer === 'error') return;
      if (!this.rvPool.has(nextPath)) {
        this.ensureRvTileEntry(host, nextPath, 0);
      }
      if (rest.length > 0) {
        this.scheduleRvPreloadQueue(host, rest);
      }
    }, RV_PRELOAD_STAGGER_MS);
  }

  /**
   * Precarga cuadros RainViewer (esquema 2 Universal Blue, 512 px) + máscara oficial de cobertura
   * únicamente cuando Doppler RV está visible, escalonando frames inactivos para evitar ráfagas HTTP 429.
   */
  public syncRainViewerPool(params: {
    radarData: RainViewerData | null;
    activeIndex: number;
    visible: boolean;
    focusLat: number;
    focusLon: number;
    fetchError: string | null;
  }): void {
    const { radarData, activeIndex, visible, focusLat, focusLon, fetchError } = params;

    if (!visible) {
      this.clearRvPreloadTimer();
      this.rvCoverageLayer?.setOpacity(0);
      for (const entry of this.rvPool.values()) {
        entry.layer.setOpacity(0);
      }
      this.emitHealth({ rainviewer: 'idle' });
      return;
    }

    const maskLayer = this.ensureCoverageMaskLayer();
    maskLayer.setOpacity(0.42);

    if (!radarData || radarData.frames.length === 0) {
      this.clearRvPreloadTimer();
      for (const entry of this.rvPool.values()) {
        entry.layer.setOpacity(0);
      }
      this.emitHealth({
        rainviewer: fetchError ? 'error' : 'loading',
      });
      return;
    }

    if (this.activeRvHost !== radarData.host) {
      this.clearRvPool();
      this.activeRvHost = radarData.host;
    }

    const desiredPaths = new Set(radarData.frames.map((f) => f.path));
    for (const [k, entry] of this.rvPool.entries()) {
      if (!desiredPaths.has(k)) {
        this.map.removeLayer(entry.layer);
        this.rvPool.delete(k);
      }
    }

    const clampedIdx = Math.min(Math.max(0, activeIndex), radarData.frames.length - 1);
    const activeFrame = radarData.frames[clampedIdx];
    const activeEntry = this.ensureRvTileEntry(radarData.host, activeFrame.path, 0.72);

    for (const [path, entry] of this.rvPool.entries()) {
      entry.layer.setOpacity(path === activeFrame.path ? 0.72 : 0);
    }

    const pendingPaths: string[] = [];
    for (let offset = 1; offset < radarData.frames.length; offset++) {
      const prevIdx = (clampedIdx - offset + radarData.frames.length) % radarData.frames.length;
      const p = radarData.frames[prevIdx].path;
      if (p !== activeFrame.path && !this.rvPool.has(p) && !pendingPaths.includes(p)) {
        pendingPaths.push(p);
      }
    }
    this.scheduleRvPreloadQueue(radarData.host, pendingPaths);

    void this.evaluatePointDopplerCoverage(focusLat, focusLon, activeEntry.status);
  }

  private async evaluatePointDopplerCoverage(
    lat: number,
    lon: number,
    tileStatus: LayerHealthStatus
  ): Promise<void> {
    const { z, x, y, px, py } = latLonToTilePixel(lat, lon, 7, 256);
    const tileKey = `${z}/${x}/${y}`;

    if (!this.coverageTileCache.has(tileKey)) {
      const pixels = await new Promise<Uint8ClampedArray | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 256;
            canvas.height = 256;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, 256, 256);
            resolve(ctx.getImageData(0, 0, 256, 256).data);
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = `https://tilecache.rainviewer.com/v2/coverage/0/256/${z}/${x}/${y}/0/0_0.png`;
      });
      this.coverageTileCache.set(tileKey, pixels);
    }

    if (this.destroyed) return;
    const data = this.coverageTileCache.get(tileKey);
    let uncovered = isParaguayChacoLikelyUncoveredByDoppler(lat, lon);
    if (data) {
      const alpha = data[(py * 256 + px) * 4 + 3];
      uncovered = alpha > 127;
    }
    this.emitHealth({
      rainviewer: uncovered ? 'no_coverage' : tileStatus === 'error' ? 'error' : 'ok',
    });
  }

  public retry(target: 'all' | 'satellite' | 'goesRadar' | 'rainviewer' = 'all'): void {
    if (target === 'all' || target === 'satellite') {
      this.retryAttempts.set('satellite', 0);
      this.clearBackoff('satellite');
      this.clearSatPool();
      this.emitHealth({ satellite: 'loading' });
    }
    if (target === 'all' || target === 'goesRadar') {
      this.retryAttempts.set('goesRadar', 0);
      this.clearBackoff('goesRadar');
      this.clearGoesPool();
      this.emitHealth({ goesRadar: 'loading' });
    }
    if (target === 'all' || target === 'rainviewer') {
      this.retryAttempts.set('rainviewer', 0);
      this.clearBackoff('rainviewer');
      this.clearRvPool();
      this.emitHealth({ rainviewer: 'loading' });
    }
  }

  public destroy(): void {
    this.destroyed = true;
    for (const k of this.backoffTimers.keys()) {
      this.clearBackoff(k);
    }
    this.clearSatPool();
    this.clearGoesPool();
    this.clearRvPool();
    if (this.rvCoverageLayer) {
      this.map.removeLayer(this.rvCoverageLayer);
      this.rvCoverageLayer = null;
    }
  }
}
