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

export function formatRealEarthTimePYST(reTime: string): string | null {
  const epochMs = parseRealEarthTimeEpoch(reTime);
  if (epochMs === null) return null;
  const pyst = new Date(epochMs).toLocaleTimeString('es-PY', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Asuncion',
  });
  return `${pyst} PYST`;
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
    const label = new Date(errItem.epochMs).toLocaleTimeString('es-PY', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Asuncion',
    });
    return {
      errTime: errItem.time,
      band13Time: bestBand13.time,
      epochMs: errItem.epochMs,
      label,
    };
  });
}

/**
 * Decodifica el color oficial NOAA-ERR (Enterprise Rain Rate) de SSEC RealEarth
 * en una intensidad normalizada [0..1].
 * Paleta real verificada:
 * - Transparente -> 0
 * - Cian/Azul claro -> lluvia débil (0.24..0.44)
 * - Azul oscuro / Verde azulado / Verde -> lluvia moderada (0.48..0.68)
 * - Amarillo / Naranja -> lluvia fuerte (0.72..0.88)
 * - Rojo / Carmesí / Magenta -> lluvia torrencial (0.90..1.00)
 */
export function decodeNoaaErrRainLevel(
  r: number,
  g: number,
  b: number,
  a: number
): number {
  if (a < 16) return 0;

  // 1. Rojo / Carmesí / Magenta (extremo / torrencial)
  if (r >= 120 && g <= 85 && b <= 120) {
    if (r >= 225) return 0.91;
    if (b >= 25) return 0.98;
    return 0.94;
  }

  // 2. Amarillo / Naranja (convectiva fuerte)
  if (r >= 195 && g >= 65 && b <= 95) {
    const t = Math.max(0, Math.min(1, (255 - g) / 185));
    return 0.72 + t * 0.16;
  }

  // 3. Verde / Verde amarillento / Verde azulado (moderada)
  if (g >= 75 && r <= 195 && b <= 160) {
    if (r >= 100) {
      const t = Math.max(0, Math.min(1, (r - 100) / 95));
      return 0.62 + t * 0.08;
    }
    const t = Math.max(0, Math.min(1, (g - 75) / 130));
    return 0.51 + t * 0.1;
  }

  // 4. Cian -> Azul -> Azul marino (débil a moderada)
  if (b >= 120 && r <= 75) {
    if (g >= 180) {
      // Cian brillante [0, 180..255, 255] = llovizna / lluvia débil inicial
      const t = Math.max(0, Math.min(1, (255 - g) / 75));
      return 0.24 + t * 0.12;
    }
    if (g >= 75) {
      // Azul medio [0, 75..179, 255]
      const t = Math.max(0, Math.min(1, (180 - g) / 105));
      return 0.36 + t * 0.1;
    }
    // Azul intenso / marino [0, 0..74, 120..255]
    return 0.48;
  }

  // 5. Fallback para pixeles antialiaseados cerca de bordes de celda
  if (a >= 40 && (r >= 90 || g >= 90 || b >= 140)) {
    return 0.22;
  }
  return 0;
}

/**
 * Decodifica brillo térmico de Banda 13 GOES-19 (10.3 µm) en escala de grises calibrada:
 * - 118..121 ≈ -30..-40°C, 145..152 ≈ -50..-60°C, 160..169 ≈ -60..-70°C, 177..185 ≈ -70..-75°C.
 * Los yunques secos (-50 a -68°C, <180 sin señal NOAA-ERR) retornan 0 para evitar falsos ecos.
 * Únicamente topes penetrantes extremos (>=180, < -71°C) aportan núcleo autónomo.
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
  b13A: number
): [number, number, number, number] | null {
  const errLevel = decodeNoaaErrRainLevel(errR, errG, errB, errA);
  const overshootingLevel = decodeBand13ConvectiveLevel(b13R, b13G, b13B, b13A);

  let intensity = Math.max(errLevel, overshootingLevel);
  if (errLevel >= 0.2 && b13A >= 24 && Math.max(Math.abs(b13R - b13G), Math.abs(b13G - b13B)) <= 18) {
    const b13Lum = (b13R + b13G + b13B) / 3;
    if (b13Lum >= 158) {
      // Lluvia física confirmada por NOAA-ERR bajo yunque frío (-60°C+): realzar núcleo convectivo
      const coreBoost = Math.min(0.24, ((b13Lum - 158) / 28) * 0.24);
      intensity = Math.max(intensity, Math.min(1, errLevel + coreBoost));
    }
  }

  if (intensity < 0.18) return null;

  if (intensity < 0.42) {
    // Verde Doppler (lluvia débil satelital)
    const t = (intensity - 0.18) / 0.24;
    return [
      Math.round(22 + t * 18),
      Math.round(182 + t * 34),
      Math.round(88 - t * 22),
      Math.round(150 + t * 36),
    ];
  }

  if (intensity < 0.64) {
    // Lima -> Amarillo (lluvia moderada)
    const t = (intensity - 0.42) / 0.22;
    return [
      Math.round(48 + t * 202),
      Math.round(216 - t * 10),
      Math.round(62 - t * 44),
      Math.round(186 + t * 22),
    ];
  }

  if (intensity < 0.80) {
    // Amarillo -> Naranja (lluvia fuerte)
    const t = (intensity - 0.64) / 0.16;
    return [
      250,
      Math.round(204 - t * 92),
      Math.round(18 + t * 6),
      Math.round(208 + t * 14),
    ];
  }

  if (intensity < 0.92) {
    // Naranja -> Rojo intenso (núcleo de tormenta)
    const t = (intensity - 0.80) / 0.12;
    return [
      Math.round(249 - t * 10),
      Math.round(112 - t * 56),
      Math.round(24 + t * 44),
      Math.round(222 + t * 12),
    ];
  }

  // Rojo -> Magenta (núcleo convectivo extremo / granizo / tope < -70°C)
  const t = Math.min(1, (intensity - 0.92) / 0.08);
  return [
    Math.round(239 - t * 7),
    Math.round(56 + t * 65),
    Math.round(68 + t * 181),
    Math.round(234 + t * 10),
  ];
}
