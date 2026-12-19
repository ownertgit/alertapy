import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { findNearestDepartment, haversineDistanceKm } from '../src/lib/geo';
import { PARAGUAY_DEPARTMENTS } from '../src/data/paraguayRegions';
import { parseOpenMeteoItem } from '../src/services/openMeteoParser';
import {
  clearOpenMeteoCooldown,
  fetchCustomPointWeather,
  getOpenMeteoCooldownMs,
  HttpStatusError,
  openMeteoFetch,
} from '../src/services/openMeteoClient';
import {
  PointInspectorController,
  runIndependentRadarRefresh,
} from '../src/services/telemetryControllers';
import { DEFAULT_PREFERENCES } from '../src/services/weatherUtils';
import type { DepartmentWeather } from '../src/services/weatherTypes';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
    },
  });
}

function makeFakePointWeather(dept = PARAGUAY_DEPARTMENTS[0]): DepartmentWeather {
  return parseOpenMeteoItem(
    {
      utc_offset_seconds: -10800,
      current: { time: '2026-12-18T15:00', temperature_2m: 30, wind_speed_10m: 12, wind_gusts_10m: 20 },
      hourly: { time: ['2026-12-18T15:00'], cape: [300] },
    },
    undefined,
    dept,
    DEFAULT_PREFERENCES,
    true
  );
}

describe('P1-4: findNearestDepartment con distancia Haversine', () => {
  it('elige el departamento más cercano en km a -23° donde la distancia euclídea en grados se equivoca', () => {
    const point = { lat: -23.0, lon: -58.0 };
    const candidates = [
      { id: 'sur_1deg', lat: -24.0, lon: -58.0 }, // 1.00° en grados, ~111.2 km
      { id: 'oeste_105deg', lat: -23.0, lon: -59.05 }, // 1.05° en grados, ~107.4 km
    ];

    const euclidDistSur = Math.hypot(candidates[0].lat - point.lat, candidates[0].lon - point.lon);
    const euclidDistOeste = Math.hypot(candidates[1].lat - point.lat, candidates[1].lon - point.lon);
    assert.ok(euclidDistSur < euclidDistOeste, 'El escenario debe confundir a la distancia euclídea');

    const kmSur = haversineDistanceKm(point.lat, point.lon, candidates[0].lat, candidates[0].lon);
    const kmOeste = haversineDistanceKm(point.lat, point.lon, candidates[1].lat, candidates[1].lon);
    assert.ok(kmOeste < kmSur);

    const nearest = findNearestDepartment(point.lat, point.lon, candidates);
    assert.equal(nearest?.id, 'oeste_105deg');
  });

  it('retorna null con lista vacía y resuelve coordenadas reales de Paraguay', () => {
    assert.equal(findNearestDepartment(-25.26, -57.58, []), null);
    const nearest = findNearestDepartment(-25.26, -57.58, PARAGUAY_DEPARTMENTS);
    assert.equal(nearest?.id, 'asuncion');
  });
});

describe('P1-7: parseOpenMeteoItem extrae variables en altura', () => {
  it('calcula windShear850To500Kmh y preserva LI y CIN cuando vienen del modelo', () => {
    const parsed = parseOpenMeteoItem(
      {
        utc_offset_seconds: -10800,
        current: {
          time: '2026-12-18T15:00',
          temperature_2m: 31,
          wind_speed_10m: 20,
          wind_gusts_10m: 85,
          weather_code: 96,
          precipitation: 10,
        },
        hourly: {
          time: ['2026-12-18T15:00'],
          cape: [2500],
          lifted_index: [-6.5],
          convective_inhibition: [45],
          wind_speed_850hPa: [30],
          wind_speed_500hPa: [72],
        },
      },
      undefined,
      PARAGUAY_DEPARTMENTS[0],
      DEFAULT_PREFERENCES
    );
    assert.equal(parsed.liftedIndex, -6.5);
    assert.equal(parsed.convectiveInhibition, 45);
    assert.equal(parsed.windShear850To500Kmh, 42);
    assert.equal(parsed.hourly[0]?.liftedIndex, -6.5);
    assert.equal(parsed.hourly[0]?.convectiveInhibition, 45);
    assert.equal(parsed.hourly[0]?.windShear850To500Kmh, 42);
  });
});

describe('P1-2: openMeteoFetch unificado con cooldown, Retry-After >120s, timeout y AbortSignal', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    clearOpenMeteoCooldown();
  });

  it('respeta Retry-After mayor a 120s y bloquea consultas posteriores sin llamar a fetch', async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      return new Response('Too Many Requests', {
        status: 429,
        headers: { 'Retry-After': '300' }, // 5 min (> antiguo tope de 120s)
      });
    };

    await assert.rejects(
      () => openMeteoFetch('https://api.open-meteo.com/v1/forecast?test=1', { fetchFn: mockFetch, retries: 3 }),
      (err: unknown) => {
        assert.ok(err instanceof HttpStatusError);
        assert.equal(err.status, 429);
        assert.ok((err.retryAfterMs ?? 0) >= 299_000);
        return true;
      }
    );
    assert.equal(calls, 1, 'No debe reintentar ante 429');
    assert.ok(getOpenMeteoCooldownMs() >= 295_000, 'El cooldown debe persistir ~300s');

    // Consulta posterior debe fallar por cooldown sin llamar a fetch
    await assert.rejects(
      () => openMeteoFetch('https://air-quality-api.open-meteo.com/v1/air-quality', { fetchFn: mockFetch }),
      (err: unknown) => err instanceof HttpStatusError && err.status === 429
    );
    assert.equal(calls, 1);
  });

  it('propagación de 429 en petición secundaria de fetchCustomPointWeather activa cooldown global', async () => {
    const calledUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('models=icon_seamless')) {
        return new Response('rate limit', { status: 429, headers: { 'Retry-After': '180' } });
      }
      if (url.includes('air-quality')) {
        return new Response(JSON.stringify({ current: { us_aqi: 20 } }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          utc_offset_seconds: -10800,
          current: { time: '2026-12-18T15:00', temperature_2m: 28 },
          hourly: { time: ['2026-12-18T15:00'] },
          daily: { time: ['2026-12-18'] },
        }),
        { status: 200 }
      );
    };

    const point = await fetchCustomPointWeather(-25.26, -57.58, PARAGUAY_DEPARTMENTS[0], DEFAULT_PREFERENCES, {
      fetchFn: mockFetch,
    });
    assert.ok(point.isCustomPoint);
    assert.ok(getOpenMeteoCooldownMs() >= 175_000, 'El 429 en icon_seamless debe activar cooldown global');
    assert.ok(
      calledUrls.every((u) => !u.includes('air-quality')),
      'Una vez activo el cooldown, AQ no debe disparar otra petición'
    );
  });

  it('aborta limpiamente ante AbortSignal externo y ante timeout', async () => {
    const ac = new AbortController();
    const hangingFetch: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const e = new Error('aborted');
          e.name = 'AbortError';
          reject(e);
        });
      });

    const p = openMeteoFetch('https://api.open-meteo.com/v1/forecast?hang=1', {
      fetchFn: hangingFetch,
      signal: ac.signal,
      timeoutMs: 5000,
    });
    ac.abort();
    await assert.rejects(() => p, (err: unknown) => err instanceof Error && err.name === 'AbortError');

    await assert.rejects(
      () =>
        openMeteoFetch('https://api.open-meteo.com/v1/forecast?slow=1', {
          fetchFn: hangingFetch,
          timeoutMs: 30,
          retries: 1,
        }),
      /Tiempo de espera agotado/i
    );
  });
});

describe('P1-1: refresco de radar independiente del cooldown de Open-Meteo', () => {
  it('ejecuta fetchRainViewer aunque Open-Meteo esté en cooldown 429', async () => {
    installMemoryLocalStorage();
    clearOpenMeteoCooldown();

    let calls = 0;
    const outcome = await runIndependentRadarRefresh({
      force: false,
      isOnline: true,
      lastRadarFetchedAt: 0,
      freshMs: 300_000,
      fetchRadar: async () => {
        calls += 1;
        return {
          ok: true,
          fetchedAt: 123456,
          data: { host: 'https://tilecache.rainviewer.com', frames: [{ time: 1, path: '/v2/radar/1' }] },
        };
      },
    });

    assert.equal(calls, 1);
    assert.equal(outcome.status, 'fetched');
    assert.equal(outcome.result?.ok, true);
  });
});

describe('P1-3: PointInspectorController con debounce, AbortController y error visible', () => {
  it('agrupa clics rápidos (debounce) y cancela la petición anterior al hacer otro clic', async () => {
    const signals: AbortSignal[] = [];
    const seenCoords: string[] = [];
    const successes: string[] = [];

    const controller = new PointInspectorController({
      debounceMs: 30,
      fetchPoint: async (lat, lon, nearest, signal) => {
        signals.push(signal);
        seenCoords.push(`${lat},${lon}`);
        await new Promise((resolve) => setTimeout(resolve, 60));
        if (signal.aborted) {
          const e = new Error('aborted');
          e.name = 'AbortError';
          throw e;
        }
        return makeFakePointWeather(nearest);
      },
      callbacks: {
        onLoadingChange: () => {},
        onSuccess: (_pt, id) => successes.push(id),
        onError: () => {},
      },
    });

    // Dos clics rápidos dentro del debounce: solo se consulta el segundo
    const p1 = controller.inspect(-25.2, -57.5, PARAGUAY_DEPARTMENTS);
    const p2 = controller.inspect(-25.5, -57.3, PARAGUAY_DEPARTMENTS);
    await new Promise((r) => setTimeout(r, 45));
    // Tercer clic mientras el segundo está en vuelo: debe abortar el segundo
    const p3 = controller.inspect(-27.33, -55.86, PARAGUAY_DEPARTMENTS);

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    assert.equal(r1, null);
    assert.equal(r2, null);
    assert.equal(r3, 'itapua');
    assert.equal(seenCoords.length, 2, 'El primer clic debe descartarse por debounce');
    assert.equal(signals[0].aborted, true, 'El segundo clic debe abortarse al llegar el tercero');
    assert.equal(signals[1].aborted, false);
    assert.deepEqual(successes, ['itapua']);
  });

  it('informa error visible y retorna null (sin cambiar departamento) cuando falla la consulta', async () => {
    const errors: Array<string | null> = [];
    const successes: string[] = [];

    const controller = new PointInspectorController({
      debounceMs: 0,
      fetchPoint: async () => {
        throw new HttpStatusError(500, 'Servidor no disponible');
      },
      callbacks: {
        onLoadingChange: () => {},
        onSuccess: (_pt, id) => successes.push(id),
        onError: (msg) => errors.push(msg),
      },
    });

    const deptId = await controller.inspect(-25.5, -54.6, PARAGUAY_DEPARTMENTS);
    assert.equal(deptId, null, 'No debe retornar departamento para evitar cambiar selectedDeptId');
    assert.equal(successes.length, 0);
    assert.ok(errors.some((e) => typeof e === 'string' && e.includes('Servidor no disponible')));
  });
});
