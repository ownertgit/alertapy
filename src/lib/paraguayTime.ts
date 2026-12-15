export const PARAGUAY_TZ = 'America/Asuncion';
export const PARAGUAY_TZ_LABEL = 'PYT';
export const PARAGUAY_UTC_OFFSET_LABEL = 'UTC-3';

function toValidDate(input: number | string | Date): Date | null {
  const dt = input instanceof Date ? input : new Date(input);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Formatea una fecha/timestamp en hora oficial de Paraguay (PYT, UTC-3 permanente
 * según Ley N° 7.354/2024) en formato 24h HH:mm o HH:mm:ss.
 */
export function formatParaguayTime(
  input: number | string | Date,
  options: { includeSeconds?: boolean; withZone?: boolean } = {}
): string {
  const { includeSeconds = false, withZone = false } = options;
  const dt = toValidDate(input);
  if (!dt) return withZone ? `--:-- ${PARAGUAY_TZ_LABEL}` : '--:--';

  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hourCycle: 'h23',
    timeZone: PARAGUAY_TZ,
  }).format(dt);

  return withZone ? `${parts} ${PARAGUAY_TZ_LABEL}` : parts;
}

/**
 * Convierte un string horario ISO local ('YYYY-MM-DDTHH:mm' o 'YYYY-MM-DDTHH:mm:ss')
 * en zona horaria America/Asuncion (UTC-3 permanente según Ley N° 7.354/2024)
 * a epoch en milisegundos UTC.
 */
export function parseParaguayIsoToEpochMs(isoStr: string): number | null {
  if (!isoStr || typeof isoStr !== 'string') return null;
  const trimmed = isoStr.trim();
  if (/[Z+-]\d{2}(?::?\d{2})?$/.test(trimmed) || trimmed.endsWith('Z')) {
    const t = Date.parse(trimmed);
    return Number.isNaN(t) ? null : t;
  }
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) {
    const fallback = Date.parse(trimmed);
    return Number.isNaN(fallback) ? null : fallback;
  }
  const [, y, m, d, hh, mm, ss] = match;
  return Date.UTC(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh) + 3, // Paraguay es UTC-3 permanente, por ende UTC = PYT + 3 horas
    Number(mm),
    Number(ss || 0)
  );
}

/**
 * Formatea un string horario ISO local ('YYYY-MM-DDTHH:mm') o 'HH:mm'
 * proveniente de series horarias con zona America/Asuncion a 'HH:mm PYT'.
 */
export function formatIsoLocalHourPYT(isoOrHhMm: string, withZone = true): string {
  const raw = String(isoOrHhMm).trim();
  const match = raw.match(/(?:^|T)(\d{2}:\d{2})/);
  const hhmm = match ? match[1] : raw;
  return withZone ? `${hhmm} ${PARAGUAY_TZ_LABEL}` : hhmm;
}

/**
 * Convierte un timestamp UTC de SSEC RealEarth ('YYYYMMDD.HHMMSS')
 * a hora oficial de Paraguay ('HH:mm PYT').
 */
export function formatRealEarthTimePYT(reTime: string, withZone = true): string | null {
  const m = String(reTime).trim().match(/^(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})(\d{2})$/);
  if (!m) return null;
  const epochMs = Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6])
  );
  return formatParaguayTime(epochMs, { withZone });
}

export function formatParaguayDayLabel(dateStr: string, index: number): string {
  if (index === 0) return 'Hoy';
  if (index === 1) return 'Mañana';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const txt = dt.toLocaleDateString('es-PY', {
      weekday: 'short',
      timeZone: PARAGUAY_TZ,
    });
    return txt.charAt(0).toUpperCase() + txt.slice(1).replace('.', '');
  } catch {
    return dateStr.slice(5);
  }
}
