interface ApiRequest {
  method?: string;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

const ALLOWED_PRODUCTS = [
  'NOAA-ERR',
  'G19-ABI-FD-BAND13',
  'G19-ABI-FD-BAND13-GRAD',
  'G19-ABI-FD-geo-color',
  'glmgroupdensity',
] as const;

const SAFE_TIME_TOKEN_REGEX = /^[0-9_T:Z.-]{4,40}$/;
const REALEARTH_URL =
  `https://realearth.ssec.wisc.edu/api/times?products=${ALLOWED_PRODUCTS.join(',')}`;
const TIMEOUT_MS = 10_000;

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
    const upstream = await fetch(REALEARTH_URL, { signal: controller.signal });
    if (!upstream.ok) {
      res.setHeader('Cache-Control', 'no-store');
      if (upstream.status === 429) {
        const retryAfter = upstream.headers.get('Retry-After');
        if (retryAfter && /^[0-9]{1,5}$/.test(retryAfter.trim())) {
          res.setHeader('Retry-After', retryAfter.trim());
        }
      }
      res.status(upstream.status === 429 ? 429 : 502).json({
        error: `RealEarth HTTP ${upstream.status}`,
      });
      return;
    }
    const raw: unknown = await upstream.json();
    if (!raw || typeof raw !== 'object') {
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ error: 'Invalid RealEarth payload' });
      return;
    }

    const src = raw as Record<string, unknown>;
    const clean: Record<string, string[]> = {};
    for (const key of ALLOWED_PRODUCTS) {
      if (!Array.isArray(src[key])) continue;
      const validTokens = src[key]
        .map((v) => String(v).trim())
        .filter((v) => SAFE_TIME_TOKEN_REGEX.test(v))
        .slice(-24);
      if (validTokens.length > 0) {
        clean[key] = validTokens;
      }
    }

    if (Object.keys(clean).length === 0) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ error: 'Empty RealEarth timestamps' });
      return;
    }

    res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=300');
    res.status(200).json(clean);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.status(504).json({ error: 'RealEarth upstream unavailable' });
  } finally {
    clearTimeout(timer);
  }
}
