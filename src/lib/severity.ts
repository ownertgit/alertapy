export type HazardSeverity = 'sin_datos' | 'normal' | 'precaucion' | 'peligro' | 'extremo';

export const SEVERITY_RANK: Record<HazardSeverity, number> = {
  sin_datos: -1,
  normal: 0,
  precaucion: 1,
  peligro: 2,
  extremo: 3,
};

export const SEVERITY_ORDER = SEVERITY_RANK;

export const SEVERITY_COLORS: Record<HazardSeverity, string> = {
  sin_datos: 'bg-slate-800 text-slate-400 border-slate-700',
  normal: 'bg-emerald-950/60 text-emerald-400 border-emerald-500/30',
  precaucion: 'bg-amber-950/60 text-amber-400 border-amber-500/30',
  peligro: 'bg-orange-950/60 text-orange-400 border-orange-500/30',
  extremo: 'bg-rose-950/60 text-rose-400 border-rose-500/30',
};

export const SEVERITY_TEXT: Record<HazardSeverity, string> = {
  sin_datos: 'Sin datos',
  normal: 'Normal',
  precaucion: 'Precaución',
  peligro: 'Peligro',
  extremo: 'Extremo',
};

export const SEVERITY_TEXT_COLOR: Record<HazardSeverity, string> = {
  sin_datos: 'text-slate-400',
  normal: 'text-emerald-400',
  precaucion: 'text-amber-400',
  peligro: 'text-orange-400',
  extremo: 'text-rose-400',
};

export const SEVERITY_HEX_COLORS: Record<HazardSeverity, string> = {
  sin_datos: '#64748B',
  normal: '#22C55E',
  precaucion: '#FACC15',
  peligro: '#F97316',
  extremo: '#EF4444',
};

export function maxSeverity(a: HazardSeverity, b: HazardSeverity): HazardSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}
