interface ApiRequest {
  method?: string;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

const DEPT_COORDS: ReadonlyArray<[number, number]> = [
  [-25.2867, -57.647], // asuncion
  [-25.3333, -57.5167], // central
  [-25.1661, -57.4856], // limpio
  [-25.5097, -54.6111], // alto_parana
  [-27.3306, -55.8667], // itapua
  [-25.4444, -56.4403], // caaguazu
  [-25.3858, -57.1408], // cordillera
  [-24.0933, -57.0786], // san_pedro
  [-23.3997, -57.4324], // concepcion
  [-25.7806, -56.4492], // guaira
  [-26.1958, -56.3681], // caazapa
  [-26.6744, -57.1458], // misiones
  [-25.6208, -57.1472], // paraguari
  [-26.8588, -58.3064], // neembucu
  [-22.5472, -55.7333], // amambay
  [-24.0625, -54.3069], // canindeyu
  [-25.0931, -57.5236], // presidente_hayes
  [-22.3394, -60.0317], // boqueron
  [-21.0406, -57.8736], // alto_paraguay
];

const OPEN_METEO_PARAMS =
  `&current=temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,precipitation,rain,weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,visibility` +
  `&hourly=temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,pressure_msl,wind_speed_10m,wind_direction_10m,precipitation,precipitation_probability,weather_code,wind_gusts_10m,cape,lifted_index,convective_inhibition,wind_speed_850hPa,wind_speed_500hPa,uv_index,visibility` +
  `&daily=temperature_2m_max,temperature_2m_min,apparent_temperature_max,uv_index_max,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,weather_code,sunrise,sunset` +
  `&timezone=America%2FAsuncion&forecast_days=7`;

const OPEN_METEO_ENSEMBLE_PARAMS =
  `&current=precipitation,rain,showers,weather_code,cloud_cover,wind_gusts_10m` +
  `&hourly=precipitation,weather_code,wind_gusts_10m,cape` +
  `&timezone=America%2FAsuncion&forecast_days=1`;

const OPEN_METEO_AQ_PARAMS = `&current=us_aqi,pm2_5,pm10&timezone=America%2FAsuncion`;
const TIMEOUT_MS = 12_000;

function isValidForecastItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Record<string, unknown>;
  if (obj.error === true) return false;
  return Boolean(
    obj.current &&
      typeof obj.current === 'object' &&
      obj.hourly &&
      typeof obj.hourly === 'object'
  );
}

async function fetchJsonSafe(url: string, signal: AbortSignal): Promise<unknown[] | null> {
  try {
    const r = await fetch(url, { signal });
    if (!r.ok) return null;
    const data: unknown = await r.json();
    const arr = Array.isArray(data) ? data : [data];
    return arr.length === DEPT_COORDS.length ? arr : null;
  } catch {
    return null;
  }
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

  const lats = DEPT_COORDS.map(([lat]) => lat.toFixed(4)).join(',');
  const lons = DEPT_COORDS.map(([, lon]) => lon.toFixed(4)).join(',');
  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}${OPEN_METEO_PARAMS}`;
  const iconUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}${OPEN_METEO_ENSEMBLE_PARAMS}&models=icon_seamless`;
  const gfsUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}${OPEN_METEO_ENSEMBLE_PARAMS}&models=gfs_seamless`;
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}${OPEN_METEO_AQ_PARAMS}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const forecastRes = await fetch(forecastUrl, { signal: controller.signal });
    if (!forecastRes.ok) {
      res.setHeader('Cache-Control', 'no-store');
      if (forecastRes.status === 429) {
        const retryAfter = forecastRes.headers.get('Retry-After');
        if (retryAfter && /^[0-9]{1,5}$/.test(retryAfter.trim())) {
          res.setHeader('Retry-After', retryAfter.trim());
        }
      }
      res.status(forecastRes.status === 429 ? 429 : 502).json({
        error: `Open-Meteo HTTP ${forecastRes.status}`,
      });
      return;
    }
    const forecastRaw: unknown = await forecastRes.json();
    const forecast = Array.isArray(forecastRaw) ? forecastRaw : [forecastRaw];
    if (forecast.length !== DEPT_COORDS.length || !forecast.every(isValidForecastItem)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ error: 'Invalid Open-Meteo payload structure' });
      return;
    }

    const [icon, gfs, airQuality] = await Promise.all([
      fetchJsonSafe(iconUrl, controller.signal),
      fetchJsonSafe(gfsUrl, controller.signal),
      fetchJsonSafe(aqUrl, controller.signal),
    ]);

    res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=600');
    res.status(200).json({
      forecast,
      icon,
      gfs,
      airQuality,
      fetchedAt: Date.now(),
    });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.status(504).json({ error: 'Open-Meteo upstream unavailable' });
  } finally {
    clearTimeout(timer);
  }
}
