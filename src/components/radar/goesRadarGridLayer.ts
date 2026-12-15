import L from 'leaflet';
import {
  band13BrightnessToCelsius,
  colorForCloudTopCelsius,
  composeGoesRadarPixel,
} from './goesRadarMath';

export interface GoesRadarGridOptions extends L.GridLayerOptions {
  errTime: string;
  band13Time: string;
  colorblindSafe?: boolean;
  onStatus?: (hasData: boolean) => void;
}

const TILE_SIZE = 256;

function loadCorsImage(url: string, signal: AbortSignal): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      img.src = '';
      resolve(null);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    img.onload = () => {
      cleanup();
      resolve(img);
    };
    img.onerror = () => {
      cleanup();
      resolve(null);
    };
    img.src = url;
  });
}

function readTilePixels(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | null
): Uint8ClampedArray | null {
  if (!img) return null;
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.drawImage(img, 0, 0, TILE_SIZE, TILE_SIZE);
  try {
    return ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
  } catch {
    return null;
  }
}

export function createGoesRadarGridLayer(options: GoesRadarGridOptions): L.GridLayer {
  const { errTime, band13Time, colorblindSafe = false, onStatus, ...gridOptions } = options;
  const controllers = new Map<HTMLElement, AbortController>();
  let reportedStatus = false;

  class GoesRadarLayer extends L.GridLayer {
    createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
      const tile = document.createElement('canvas');
      tile.width = TILE_SIZE;
      tile.height = TILE_SIZE;

      const controller = new AbortController();
      controllers.set(tile, controller);

      const errUrl = `https://realearth.ssec.wisc.edu/tiles/NOAA-ERR/${coords.z}/${coords.x}/${coords.y}.png?time=${encodeURIComponent(errTime)}`;
      const b13Url = `https://realearth.ssec.wisc.edu/tiles/G19-ABI-FD-BAND13/${coords.z}/${coords.x}/${coords.y}.png?time=${encodeURIComponent(band13Time)}`;

      Promise.all([
        loadCorsImage(errUrl, controller.signal),
        loadCorsImage(b13Url, controller.signal),
      ])
        .then(([errImg, b13Img]) => {
          if (controller.signal.aborted) {
            done(undefined, tile);
            return;
          }

          if (!errImg && !b13Img) {
            if (!reportedStatus && onStatus) {
              reportedStatus = true;
              onStatus(false);
            }
            done(undefined, tile);
            return;
          }

          const errScratch = document.createElement('canvas');
          const b13Scratch = document.createElement('canvas');
          const errPixels = readTilePixels(errScratch, errImg);
          const b13Pixels = readTilePixels(b13Scratch, b13Img);

          if (!errPixels && !b13Pixels) {
            if (!reportedStatus && onStatus) {
              reportedStatus = true;
              onStatus(false);
            }
            done(undefined, tile);
            return;
          }

          if (!reportedStatus && onStatus) {
            reportedStatus = true;
            onStatus(true);
          }

          const outCtx = tile.getContext('2d');
          if (outCtx) {
            const outImg = outCtx.createImageData(TILE_SIZE, TILE_SIZE);
            const out = outImg.data;
            const total = TILE_SIZE * TILE_SIZE;

            for (let i = 0; i < total; i++) {
              const p = i * 4;
              const rgba = composeGoesRadarPixel(
                errPixels ? errPixels[p] : 0,
                errPixels ? errPixels[p + 1] : 0,
                errPixels ? errPixels[p + 2] : 0,
                errPixels ? errPixels[p + 3] : 0,
                b13Pixels ? b13Pixels[p] : 0,
                b13Pixels ? b13Pixels[p + 1] : 0,
                b13Pixels ? b13Pixels[p + 2] : 0,
                b13Pixels ? b13Pixels[p + 3] : 0,
                colorblindSafe
              );
              if (!rgba) continue;
              out[p] = rgba[0];
              out[p + 1] = rgba[1];
              out[p + 2] = rgba[2];
              out[p + 3] = rgba[3];
            }
            outCtx.putImageData(outImg, 0, 0);
          }

          done(undefined, tile);
        })
        .catch(() => {
          done(undefined, tile);
        });

      return tile;
    }
  }

  const layer = new GoesRadarLayer({
    tileSize: TILE_SIZE,
    maxNativeZoom: 7,
    maxZoom: 14,
    ...gridOptions,
  });

  layer.on('tileunload', (e: L.TileEvent) => {
    const controller = controllers.get(e.tile);
    if (controller) {
      controller.abort();
      controllers.delete(e.tile);
    }
  });

  return layer;
}

export interface CloudTopGridOptions extends L.GridLayerOptions {
  band13Time: string | null;
  cacheBucket: number;
  colorblindSafe?: boolean;
  onStatus?: (hasData: boolean) => void;
}

export function createCloudTopCelsiusGridLayer(options: CloudTopGridOptions): L.GridLayer {
  const { band13Time, cacheBucket, colorblindSafe = false, onStatus, ...gridOptions } = options;
  const controllers = new Map<HTMLElement, AbortController>();
  let reportedStatus = false;

  class CloudTopCelsiusLayer extends L.GridLayer {
    createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
      const tile = document.createElement('canvas');
      tile.width = TILE_SIZE;
      tile.height = TILE_SIZE;

      const controller = new AbortController();
      controllers.set(tile, controller);

      const query = band13Time ? `time=${encodeURIComponent(band13Time)}` : `v=${cacheBucket}`;
      const b13Url = `https://realearth.ssec.wisc.edu/tiles/G19-ABI-FD-BAND13/${coords.z}/${coords.x}/${coords.y}.png?${query}`;

      loadCorsImage(b13Url, controller.signal)
        .then((b13Img) => {
          if (controller.signal.aborted) {
            done(undefined, tile);
            return;
          }
          const scratch = document.createElement('canvas');
          const pixels = readTilePixels(scratch, b13Img);
          if (!pixels) {
            if (!reportedStatus && onStatus) {
              reportedStatus = true;
              onStatus(false);
            }
            done(undefined, tile);
            return;
          }

          if (!reportedStatus && onStatus) {
            reportedStatus = true;
            onStatus(true);
          }

          const outCtx = tile.getContext('2d');
          if (outCtx) {
            const outImg = outCtx.createImageData(TILE_SIZE, TILE_SIZE);
            const out = outImg.data;
            const total = TILE_SIZE * TILE_SIZE;

            for (let i = 0; i < total; i++) {
              const p = i * 4;
              if (pixels[p + 3] < 24) continue;
              const lum = (pixels[p] + pixels[p + 1] + pixels[p + 2]) / 3;
              const tempC = band13BrightnessToCelsius(lum);
              if (tempC === null) continue;
              const rgba = colorForCloudTopCelsius(tempC, colorblindSafe);
              if (!rgba) continue;
              out[p] = rgba[0];
              out[p + 1] = rgba[1];
              out[p + 2] = rgba[2];
              out[p + 3] = rgba[3];
            }
            outCtx.putImageData(outImg, 0, 0);
          }
          done(undefined, tile);
        })
        .catch(() => {
          done(undefined, tile);
        });

      return tile;
    }
  }

  const layer = new CloudTopCelsiusLayer({
    tileSize: TILE_SIZE,
    maxNativeZoom: 7,
    maxZoom: 14,
    ...gridOptions,
  });

  layer.on('tileunload', (e: L.TileEvent) => {
    const controller = controllers.get(e.tile);
    if (controller) {
      controller.abort();
      controllers.delete(e.tile);
    }
  });

  return layer;
}
