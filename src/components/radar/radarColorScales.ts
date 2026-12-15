import type { SatelliteMetricFocus } from './radarTypes';

export interface LegendStop {
  label: string;
  hex: string;
  bgClass: string;
  ariaLabel: string;
}

export interface RainIntensityMetrics {
  mmh: number;
  dbz: number;
}

/**
 * Convierte una intensidad normalizada [0..1] (NOAA-ERR / GOES-19 / modelo)
 * a tasa de lluvia aproximada (mm/h) y reflectividad equivalente (dBZ, Z = 200 R^1.6).
 */
export function intensityToRainRateAndDbz(intensity: number): RainIntensityMetrics {
  const clamped = Math.max(0.05, Math.min(1, intensity));
  // Mapeo no lineal calibrado: 0.2 -> ~0.8 mm/h (~21 dBZ), 0.5 -> ~6 mm/h (~35 dBZ), 0.9 -> ~42 mm/h (~49 dBZ), 1.0 -> ~68 mm/h (~53 dBZ)
  const mmh = Math.round(Math.pow(clamped, 2.75) * 68 * 10) / 10;
  const dbz = Math.round(10 * Math.log10(200 * Math.pow(Math.max(0.05, mmh), 1.6)));
  return { mmh, dbz: Math.max(10, Math.min(65, dbz)) };
}

/**
 * Escala de color para lluvia/radar con soporte de paleta estándar y paleta apta para daltonismo
 * (progresión luminosa Okabe-Ito/Cividis con alto contraste sobre fondo #070B12).
 */
export function colorForPrecipitationIntensity(
  intensity: number,
  colorblindSafe = false
): [number, number, number, number] | null {
  if (!Number.isFinite(intensity) || intensity < 0.18) return null;

  if (colorblindSafe) {
    // Paleta apta para protanopia / deuteranopia / tritanopia (azul cielo -> azul cobalto -> amarillo oro -> bermellón -> rosa claro)
    if (intensity < 0.42) {
      const t = (intensity - 0.18) / 0.24;
      return [
        Math.round(56 - t * 18),
        Math.round(189 - t * 90),
        Math.round(248 - t * 13),
        Math.round(162 + t * 32),
      ];
    }
    if (intensity < 0.64) {
      const t = (intensity - 0.42) / 0.22;
      return [
        Math.round(38 + t * 212),
        Math.round(99 + t * 105),
        Math.round(235 - t * 214),
        Math.round(194 + t * 18),
      ];
    }
    if (intensity < 0.80) {
      const t = (intensity - 0.64) / 0.16;
      return [
        Math.round(250 - t * 16),
        Math.round(204 - t * 116),
        Math.round(21 - t * 9),
        Math.round(212 + t * 14),
      ];
    }
    if (intensity < 0.92) {
      const t = (intensity - 0.80) / 0.12;
      return [
        Math.round(234 + t * 14),
        Math.round(88 + t * 26),
        Math.round(12 + t * 144),
        Math.round(226 + t * 12),
      ];
    }
    const t = Math.min(1, (intensity - 0.92) / 0.08);
    return [
      Math.round(248 + t * 7),
      Math.round(114 + t * 110),
      Math.round(156 + t * 88),
      244,
    ];
  }

  // Paleta estándar de radar meteorológico
  if (intensity < 0.42) {
    const t = (intensity - 0.18) / 0.24;
    return [
      Math.round(22 + t * 18),
      Math.round(182 + t * 34),
      Math.round(88 - t * 22),
      Math.round(150 + t * 36),
    ];
  }
  if (intensity < 0.64) {
    const t = (intensity - 0.42) / 0.22;
    return [
      Math.round(48 + t * 202),
      Math.round(216 - t * 10),
      Math.round(62 - t * 44),
      Math.round(186 + t * 22),
    ];
  }
  if (intensity < 0.80) {
    const t = (intensity - 0.64) / 0.16;
    return [
      250,
      Math.round(204 - t * 92),
      Math.round(18 + t * 6),
      Math.round(208 + t * 14),
    ];
  }
  if (intensity < 0.92) {
    const t = (intensity - 0.80) / 0.12;
    return [
      Math.round(249 - t * 10),
      Math.round(112 - t * 56),
      Math.round(24 + t * 44),
      Math.round(222 + t * 12),
    ];
  }
  const t = Math.min(1, (intensity - 0.92) / 0.08);
  return [
    Math.round(239 - t * 7),
    Math.round(56 + t * 65),
    Math.round(68 + t * 181),
    Math.round(234 + t * 10),
  ];
}

/**
 * Escala termográfica de Tope de Nube (°C) con variante estándar y variante daltónica (Plasma luminosa).
 */
export function colorForCloudTopScale(
  tempC: number,
  colorblindSafe = false
): [number, number, number, number] | null {
  if (!Number.isFinite(tempC) || tempC > -20) return null;

  if (colorblindSafe) {
    // Plasma-like luminancia creciente: índigo -> violeta -> magenta -> naranja -> amarillo crema
    if (tempC > -40) {
      const t = Math.min(1, (-20 - tempC) / 20);
      return [
        Math.round(99 + t * 55),
        Math.round(102 - t * 25),
        Math.round(241 - t * 10),
        Math.round(108 + t * 62),
      ];
    }
    if (tempC > -55) {
      const t = Math.min(1, (-40 - tempC) / 15);
      return [
        Math.round(154 + t * 62),
        Math.round(77 - t * 10),
        Math.round(231 - t * 75),
        Math.round(170 + t * 28),
      ];
    }
    if (tempC > -68) {
      const t = Math.min(1, (-55 - tempC) / 13);
      return [
        Math.round(216 + t * 35),
        Math.round(67 + t * 79),
        Math.round(156 - t * 96),
        Math.round(198 + t * 22),
      ];
    }
    if (tempC > -78) {
      const t = Math.min(1, (-68 - tempC) / 10);
      return [
        Math.round(251 + t * 3),
        Math.round(146 + t * 74),
        Math.round(60 + t * 48),
        Math.round(220 + t * 18),
      ];
    }
    const t = Math.min(1, (-78 - tempC) / 7);
    return [
      254,
      Math.round(220 + t * 24),
      Math.round(108 + t * 76),
      244,
    ];
  }

  // Escala termográfica estándar
  if (tempC > -40) {
    const t = Math.min(1, (-20 - tempC) / 20);
    return [
      Math.round(56 - t * 20),
      Math.round(189 - t * 25),
      248,
      Math.round(95 + t * 65),
    ];
  }
  if (tempC > -55) {
    const t = Math.min(1, (-40 - tempC) / 15);
    return [
      Math.round(20 + t * 110),
      Math.round(184 + t * 42),
      Math.round(166 - t * 90),
      Math.round(160 + t * 32),
    ];
  }
  if (tempC > -68) {
    const t = Math.min(1, (-55 - tempC) / 13);
    return [
      250,
      Math.round(204 - t * 88),
      Math.round(21 + t * 14),
      Math.round(192 + t * 26),
    ];
  }
  if (tempC > -78) {
    const t = Math.min(1, (-68 - tempC) / 10);
    return [
      Math.round(239 - t * 18),
      Math.round(68 - t * 30),
      Math.round(68 - t * 10),
      Math.round(218 + t * 20),
    ];
  }
  const t = Math.min(1, (-78 - tempC) / 7);
  return [
    Math.round(232 + t * 21),
    Math.round(121 + t * 110),
    249,
    242,
  ];
}

export function getPrecipLegendStops(
  metricFocus: SatelliteMetricFocus,
  forecastHourOffset: number,
  colorblindSafe = false
): LegendStop[] {
  if (metricFocus === 'calor_uv') {
    return colorblindSafe
      ? [
          { label: '29–34° / UV 4', hex: '#38BDF8', bgClass: 'bg-[#38BDF8]', ariaLabel: 'Calor moderado o UV 4' },
          { label: '35–39° / UV 8', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Calor elevado o UV 8' },
          { label: '≥40° / UV 11+', hex: '#EA580C', bgClass: 'bg-[#EA580C]', ariaLabel: 'Calor extremo o UV crítico' },
        ]
      : [
          { label: '29–34° / UV 4', hex: '#22C55E', bgClass: 'bg-[#22C55E]', ariaLabel: 'Calor moderado o UV 4' },
          { label: '35–39° / UV 8', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Calor elevado o UV 8' },
          { label: '≥40° / UV 11+', hex: '#EF4444', bgClass: 'bg-[#EF4444]', ariaLabel: 'Calor extremo o UV crítico' },
        ];
  }
  if (metricFocus === 'aire_humo') {
    return colorblindSafe
      ? [
          { label: 'AQI 50–100', hex: '#38BDF8', bgClass: 'bg-[#38BDF8]', ariaLabel: 'Aire moderado' },
          { label: 'AQI 101–150', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Aire insalubre' },
          { label: 'AQI ≥151', hex: '#EA580C', bgClass: 'bg-[#EA580C]', ariaLabel: 'Aire muy insalubre o humo denso' },
        ]
      : [
          { label: 'AQI 50–100', hex: '#22C55E', bgClass: 'bg-[#22C55E]', ariaLabel: 'Aire moderado' },
          { label: 'AQI 101–150', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Aire insalubre' },
          { label: 'AQI ≥151', hex: '#EF4444', bgClass: 'bg-[#EF4444]', ariaLabel: 'Aire muy insalubre o humo denso' },
        ];
  }
  if (metricFocus === 'ciclones_tornados' || metricFocus === 'electrocucion') {
    return colorblindSafe
      ? [
          { label: 'Bajo (<35)', hex: '#38BDF8', bgClass: 'bg-[#38BDF8]', ariaLabel: 'Índice bajo' },
          { label: 'Elevado (35–69)', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Índice elevado' },
          { label: 'Crítico (≥70)', hex: '#EA580C', bgClass: 'bg-[#EA580C]', ariaLabel: 'Índice crítico' },
        ]
      : [
          { label: 'Bajo (<35)', hex: '#22C55E', bgClass: 'bg-[#22C55E]', ariaLabel: 'Índice bajo' },
          { label: 'Elevado (35–69)', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Índice elevado' },
          { label: 'Crítico (≥70)', hex: '#EF4444', bgClass: 'bg-[#EF4444]', ariaLabel: 'Índice crítico' },
        ];
  }

  // Lluvia / Radar / Raudales / Proyección +12h con mm/h y dBZ
  if (colorblindSafe) {
    return [
      { label: '1 mm/h (23 dBZ)', hex: '#38BDF8', bgClass: 'bg-[#38BDF8]', ariaLabel: 'Lluvia débil 1 milímetro por hora o 23 dBZ' },
      { label: '5 mm/h (34 dBZ)', hex: '#2563EB', bgClass: 'bg-[#2563EB]', ariaLabel: 'Lluvia moderada 5 milímetros por hora o 34 dBZ' },
      { label: '15 mm/h (42 dBZ)', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Lluvia fuerte 15 milímetros por hora o 42 dBZ' },
      { label: '35+ mm/h (48 dBZ)', hex: '#EA580C', bgClass: 'bg-[#EA580C]', ariaLabel: 'Tormenta severa 35 milímetros por hora o más' },
    ];
  }

  if (forecastHourOffset > 0) {
    return [
      { label: '1 mm/h (23 dBZ)', hex: '#22C55E', bgClass: 'bg-[#22C55E]', ariaLabel: 'Lluvia débil estimada 1 mm/h' },
      { label: '8 mm/h (37 dBZ)', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Lluvia moderada estimada 8 mm/h' },
      { label: '25+ mm/h (45 dBZ)', hex: '#EF4444', bgClass: 'bg-[#EF4444]', ariaLabel: 'Lluvia intensa estimada 25 mm/h o más' },
    ];
  }

  return [
    { label: '1 mm/h (23 dBZ)', hex: '#22C55E', bgClass: 'bg-[#22C55E]', ariaLabel: 'Lluvia débil 1 milímetro por hora o 23 dBZ' },
    { label: '8 mm/h (37 dBZ)', hex: '#FACC15', bgClass: 'bg-[#FACC15]', ariaLabel: 'Lluvia moderada 8 milímetros por hora o 37 dBZ' },
    { label: '25 mm/h (45 dBZ)', hex: '#EF4444', bgClass: 'bg-[#EF4444]', ariaLabel: 'Tormenta fuerte 25 milímetros por hora o 45 dBZ' },
    { label: '50+ mm/h (50+ dBZ)', hex: '#E879F9', bgClass: 'bg-[#E879F9]', ariaLabel: 'Núcleo severo 50 milímetros por hora o más' },
  ];
}

export function getCloudTopLegendStops(colorblindSafe = false): LegendStop[] {
  if (colorblindSafe) {
    return [
      { label: '-30°C', hex: '#818CF8', bgClass: 'bg-[#818CF8]', ariaLabel: 'Tope nuboso -30 grados Celsius' },
      { label: '-50°C', hex: '#C084FC', bgClass: 'bg-[#C084FC]', ariaLabel: 'Tope nuboso -50 grados Celsius' },
      { label: '-65°C', hex: '#F472B6', bgClass: 'bg-[#F472B6]', ariaLabel: 'Tope nuboso -65 grados Celsius' },
      { label: '-75°C', hex: '#FB923C', bgClass: 'bg-[#FB923C]', ariaLabel: 'Tope nuboso -75 grados Celsius' },
      { label: '≤-80°C', hex: '#FEF08A', bgClass: 'bg-[#FEF08A]', ariaLabel: 'Tope penetrante extremo -80 grados Celsius o menor' },
    ];
  }
  return [
    { label: '-30°C', hex: '#38BDF8', bgClass: 'bg-[#38BDF8]', ariaLabel: 'Tope nuboso -30 grados Celsius' },
    { label: '-50°C', hex: '#22C55E', bgClass: 'bg-[#22C55E]', ariaLabel: 'Tope nuboso -50 grados Celsius' },
    { label: '-65°C', hex: '#FB923C', bgClass: 'bg-[#FB923C]', ariaLabel: 'Tope nuboso -65 grados Celsius' },
    { label: '-75°C', hex: '#EF4444', bgClass: 'bg-[#EF4444]', ariaLabel: 'Tope nuboso -75 grados Celsius' },
    { label: '≤-80°C', hex: '#E879F9', bgClass: 'bg-[#E879F9]', ariaLabel: 'Tope penetrante extremo -80 grados Celsius o menor' },
  ];
}

export function estimateCloudTopCelsiusFromRgba(
  r: number,
  g: number,
  b: number,
  a: number,
  colorblindSafe = false
): number | null {
  if (a < 32) return null;
  let bestTemp: number | null = null;
  let bestDist = Infinity;
  for (let temp = -22; temp >= -84; temp -= 2) {
    const c = colorForCloudTopScale(temp, colorblindSafe);
    if (!c) continue;
    const dist = (c[0] - r) * (c[0] - r) + (c[1] - g) * (c[1] - g) + (c[2] - b) * (c[2] - b);
    if (dist < bestDist) {
      bestDist = dist;
      bestTemp = temp;
    }
  }
  return bestDist <= 4200 ? bestTemp : null;
}

export function estimateRainFromRgba(
  r: number,
  g: number,
  b: number,
  a: number,
  colorblindSafe = false
): RainIntensityMetrics | null {
  if (a < 32) return null;
  let bestIntensity: number | null = null;
  let bestDist = Infinity;
  for (let step = 0.2; step <= 1.001; step += 0.05) {
    const c = colorForPrecipitationIntensity(step, colorblindSafe);
    if (!c) continue;
    const dist = (c[0] - r) * (c[0] - r) + (c[1] - g) * (c[1] - g) + (c[2] - b) * (c[2] - b);
    if (dist < bestDist) {
      bestDist = dist;
      bestIntensity = step;
    }
  }
  if (bestIntensity === null || bestDist > 4200) return null;
  return intensityToRainRateAndDbz(bestIntensity);
}

