interface ApiRequest {
  method?: string;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

const DEFAULT_HOST = 'https://tilecache.rainviewer.com';
const RAINVIEWER_URL = 'https://api.rainviewer.com/public/weather-maps.json';
const TIMEOUT_MS = 10_000;

function sanitizeRainViewer(json: unknown): {
  host: string;
  generated?: number;
  radar: { past: Array<{ time: number; path: string }> };
} | null {
  if (!json || typeof json !== 'object') return null;
  const obj = json as { host?: unknown; generated?: unknown; radar?: { past?: unknown } };
  const pastRaw = Array.isArray(obj.radar?.past) ? obj.radar.past : [];
  const past = pastRaw
    .filter(
      (f): f is { time: number; path: string } =>
        Boolean(f) &&
        typeof f === 'object' &&
        typeof (f as { time?: unknown }).time === 'number' &&
        Number.isFinite((f as { time: number }).time) &&
        (f as { time: number }).time > 0 &&
        typeof (f as { path?: unknown }).path === 'string' &&
        (f as { path: string }).path.startsWith('/') &&
        !(f as { path: string }).path.startsWith('//') &&
        (f as { path: string }).path.length <= 120
    )
    .slice(-30)
    .map((f) => ({ time: f.time, path: f.path }));

  if (past.length === 0) return null;

  let safeHost = DEFAULT_HOST;
  if (typeof obj.host === 'string' && obj.host.trim().length > 0) {
    try {
      const parsed = new URL(obj.host.trim());
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol === 'https:' &&
        (host === 'rainviewer.com' || host.endsWith('.rainviewer.com'))
      ) {
        safeHost = parsed.origin;
      }
    } catch {
      safeHost = DEFAULT_HOST;
    }
  }

  return {
    host: safeHost,
    generated:
      typeof obj.generated === 'number' && Number.isFinite(obj.generated) && obj.generated >= 0
        ? obj.generated
        : undefined,
    radar: { past },
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.setHeader('Cache-Control', 'no-store');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const upstream = await fetch(RAINVIEWER_URL, { signal: controller.signal });
    if (!upstream.ok) {
      res.setHeader('Cache-Control', 'no-store');
      if (upstream.status === 429) {
        const retryAfter = upstream.headers.get('Retry-After');
        if (retryAfter && /^[0-9]{1,5}$/.test(retryAfter.trim())) {
          res.setHeader('Retry-After', retryAfter.trim());
        }
      }
      res.status(upstream.status === 429 ? 429 : 502).json({
        error: `RainViewer HTTP ${upstream.status}`,
      });
      return;
    }
    const raw: unknown = await upstream.json();
    const clean = sanitizeRainViewer(raw);
    if (!clean) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ error: 'Empty RainViewer payload' });
      return;
    }

    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=300');
    res.status(200).json(clean);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.status(504).json({ error: 'RainViewer upstream unavailable' });
  } finally {
    clearTimeout(timer);
  }
}
