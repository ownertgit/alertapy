import { formatParaguayTime, formatRealEarthTimePYT as formatReTimePYT } from '../../lib/paraguayTime';
import { colorForCloudTopScale, colorForPrecipitationIntensity } from './radarColorScales';

export interface GoesRadarFrame {
  errTime: string;
  band13Time: string;
  epochMs: number;
  label: string;
}

const RE_TIME_REGEX = /^(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})(\d{2})$/;

export function parseRealEarthTimeEpoch(reTime: string): number | null {
  const m = String(reTime).trim().match(RE_TIME_REGEX);
  if (!m) return null;
  return Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6])
  );
}

export function formatRealEarthTimePYT(reTime: string): string | null {
  return formatReTimePYT(reTime, true);
}

export function buildGoesRadarTimeline(
  errTimes: readonly string[],
  band13Times: readonly string[],
  maxFrames = 7
): GoesRadarFrame[] {
  const parsedErr = errTimes
    .map((t) => ({ time: t, epochMs: parseRealEarthTimeEpoch(t) }))
    .filter((item): item is { time: string; epochMs: number } => item.epochMs !== null)
    .sort((a, b) => a.epochMs - b.epochMs);

  const parsedBand13 = band13Times
    .map((t) => ({ time: t, epochMs: parseRealEarthTimeEpoch(t) }))
    .filter((item): item is { time: string; epochMs: number } => item.epochMs !== null)
    .sort((a, b) => a.epochMs - b.epochMs);

  if (parsedErr.length === 0 || parsedBand13.length === 0) return [];

  const slicedErr = parsedErr.slice(-Math.max(1, maxFrames));

  return slicedErr.map((errItem) => {
    let bestBand13 = parsedBand13[parsedBand13.length - 1];
    let bestDiff = Math.abs(bestBand13.epochMs - errItem.epochMs);
    for (const cand of parsedBand13) {
      const diff = Math.abs(cand.epochMs - errItem.epochMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestBand13 = cand;
      }
    }
    const label = formatParaguayTime(errItem.epochMs, { withZone: false });
    return {
      errTime: errItem.time,
      band13Time: bestBand13.time,
      epochMs: errItem.epochMs,
      label,
    };
  });
}

/**
 * Estima la temperatura de brillo de tope nuboso (°C) a partir de la luminancia
 * calibrada del canal limpio IR Banda 13 (10,3 µm) de GOES-19 RealEarth.
 * Retorna null para superficie/nubes cálidas (> -20 °C).
 */
export function band13BrightnessToCelsius(lum: number): number | null {
  if (!Number.isFinite(lum) || lum < 96) return null;
  const clamped = Math.min(200, lum);
  const tempC = -20 - ((clamped - 96) / 104) * 65;
  return Math.round(tempC * 10) / 10;
}

/**
 * Mapea temperatura de tope de nube (°C) a escala termográfica calibrada:
 * - -20..-40 °C: Celeste/Azul (nube alta / yunque delgado)
 * - -40..-55 °C: Esmeralda/Verde (desarrollo convectivo)
 * - -55..-68 °C: Amarillo/Naranja (convección profunda)
 * - -68..-78 °C: Rojo carmesí (núcleo severo)
 * - <= -78 °C: Magenta/Violeta brillante (tope penetrante extremo)
 */
export function colorForCloudTopCelsius(
  tempC: number,
  colorblindSafe = false
): [number, number, number, number] | null {
  return colorForCloudTopScale(tempC, colorblindSafe);
}

/**
 * Decodifica el color oficial NOAA-ERR (Enterprise Rain Rate) de SSEC RealEarth
 * en una intensidad normalizada [0..1].
 */
export function decodeNoaaErrRainLevel(
  r: number,
  g: number,
  b: number,
  a: number
): number {
  if (a < 16) return 0;

  if (r >= 120 && g <= 85 && b <= 120) {
    if (r >= 225) return 0.91;
    if (b >= 25) return 0.98;
    return 0.94;
  }

  if (r >= 195 && g >= 65 && b <= 95) {
    const t = Math.max(0, Math.min(1, (255 - g) / 185));
    return 0.72 + t * 0.16;
  }

  if (g >= 75 && r <= 195 && b <= 160) {
    if (r >= 100) {
      const t = Math.max(0, Math.min(1, (r - 100) / 95));
      return 0.62 + t * 0.08;
    }
    const t = Math.max(0, Math.min(1, (g - 75) / 130));
    return 0.51 + t * 0.1;
  }

  if (b >= 120 && r <= 75) {
    if (g >= 180) {
      const t = Math.max(0, Math.min(1, (255 - g) / 75));
      return 0.24 + t * 0.12;
    }
    if (g >= 75) {
      const t = Math.max(0, Math.min(1, (180 - g) / 105));
      return 0.36 + t * 0.1;
    }
    return 0.48;
  }

  if (a >= 40 && (r >= 90 || g >= 90 || b >= 140)) {
    return 0.22;
  }
  return 0;
}

/**
 * Decodifica brillo térmico de Banda 13 GOES-19 (10.3 µm) en escala de grises calibrada.
 */
export function decodeBand13ConvectiveLevel(
  r: number,
  g: number,
  b: number,
  a: number
): number {
  if (a < 24) return 0;
  if (Math.max(Math.abs(r - g), Math.abs(g - b)) > 18) return 0;
  const lum = (r + g + b) / 3;
  if (lum < 180) return 0;
  const t = Math.max(0, Math.min(1, (lum - 180) / 35));
  return 0.78 + t * 0.22;
}

/**
 * Fusiona un píxel NOAA-ERR (tasa física satelital) + GOES-19 Banda 13 (tope convectivo frío)
 * en color de mampara de radar estilo Doppler de alto contraste.
 */
export function composeGoesRadarPixel(
  errR: number,
  errG: number,
  errB: number,
  errA: number,
  b13R: number,
  b13G: number,
  b13B: number,
  b13A: number,
  colorblindSafe = false
): [number, number, number, number] | null {
  const errLevel = decodeNoaaErrRainLevel(errR, errG, errB, errA);
  const overshootingLevel = decodeBand13ConvectiveLevel(b13R, b13G, b13B, b13A);

  let intensity = Math.max(errLevel, overshootingLevel);
  if (errLevel >= 0.2 && b13A >= 24 && Math.max(Math.abs(b13R - b13G), Math.abs(b13G - b13B)) <= 18) {
    const b13Lum = (b13R + b13G + b13B) / 3;
    if (b13Lum >= 158) {
      const coreBoost = Math.min(0.24, ((b13Lum - 158) / 28) * 0.24);
      intensity = Math.max(intensity, Math.min(1, errLevel + coreBoost));
    }
  }

  return colorForPrecipitationIntensity(intensity, colorblindSafe);
}
