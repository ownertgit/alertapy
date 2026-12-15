import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PARAGUAY_DEPARTMENTS } from '../src/data/paraguayRegions';
import { sanitizePreferences } from '../src/hooks/usePreferences';
import { evaluateDepartmentHazards, type RawDepartmentWeather } from '../src/services/hazardEvaluator';
import { DEFAULT_PREFERENCES } from '../src/services/weatherUtils';
import { buildPersonalizedAlertMessage } from '../src/services/pushService';
import {
  ALERT_COOLDOWN_STORAGE_KEY,
  evaluateAlertDispatch,
  loadPersistedAlertTracks,
  savePersistedAlertTracks,
  type StorageLike,
} from '../src/services/alertDispatchState';
import { validateOpenMeteoResponse } from '../src/services/openMeteoValidator';
import { parseOpenMeteoItem } from '../src/services/openMeteoParser';
import { findUpcomingDepartmentRisk } from '../src/services/advanceAlerts';
import {
  colorForRadarValue,
  getNormalizedMetric,
  interpolateFieldAtLatLon,
} from '../src/components/radar/radarFieldMath';
import {
  buildGoesRadarTimeline,
  composeGoesRadarPixel,
  decodeBand13ConvectiveLevel,
  decodeNoaaErrRainLevel,
  formatRealEarthTimePYST,
} from '../src/components/radar/goesRadarMath';
import type { HourlyPoint } from '../src/services/weatherTypes';

const ASUNCION = PARAGUAY_DEPARTMENTS[0];

function makeRawWeather(overrides: Partial<RawDepartmentWeather> = {}): RawDepartmentWeather {
  return {
    department: ASUNCION,
    timestamp: '2026-12-14T15:00',
    modelRunTime: 'Observación: 15:00 PYST',
    temperature: 28,
    apparentTemperature: 29,
    relativeHumidity: 62,
    dewPoint: 19,
    precipitation: 0,
    rain: 0,
    weatherCode: 1,
    weatherLabel: 'Mayormente despejado',
    cloudCover: 20,
    cloudCoverLow: 10,
    cloudCoverMid: 10,
    cloudCoverHigh: 0,
    surfacePressure: 1012,
    pressureMsl: 1012,
    pressureTrend3h: 0,
    windSpeed: 14,
    windGusts: 22,
    windDirection: 180,
    cape: 200,
    uvIndex: 3,
    visibilityKm: 10,
    usAqi: 28,
    pm25: 6,
    pm10: 12,
    airQualityAvailable: true,
    rain6hAccumulated: 0,
    hourly: [],
    daily: [],
    ...overrides,
  };
}

function createMemoryStorage(): StorageLike & { store: Record<string, string> } {
  const store: Record<string, string> = {};
  return {
    store,
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = value;
    },
  };
}

describe('sanitizePreferences (preferencias fuera de rango y migración)', () => {
  it('acota valores fuera de rango, reemplaza NaN/Infinity y migra alertWind', () => {
    const clean = sanitizePreferences({
      monitoredDepartmentIds: ['asuncion', 'departamento_inexistente', 'asuncion', 'central'],
      windGustThresholdKmh: 999,
      rainThresholdMmh: -10,
      heatThresholdC: Number.NaN,
      uvThreshold: Number.POSITIVE_INFINITY,
      aqiThreshold: 15,
      sirenVolume: 5,
      sirenTone: 'tono_desconocido' as never,
      advanceLeadHours: 1,
      // Omitimos alertWind y advanceAlertsEnabled para validar migración desde v1/v2 antiguo
    });

    assert.deepEqual(clean.monitoredDepartmentIds, ['asuncion', 'central']);
    assert.equal(clean.windGustThresholdKmh, 120);
    assert.equal(clean.rainThresholdMmh, 5);
    assert.equal(clean.heatThresholdC, DEFAULT_PREFERENCES.heatThresholdC);
    assert.equal(clean.uvThreshold, DEFAULT_PREFERENCES.uvThreshold);
    assert.equal(clean.aqiThreshold, 60);
    assert.equal(clean.sirenVolume, 1);
    assert.equal(clean.sirenTone, DEFAULT_PREFERENCES.sirenTone);
    assert.equal(clean.alertWind, true);
    assert.equal(clean.advanceAlertsEnabled, true);
    assert.equal(clean.advanceLeadHours, 2);

    const cleanMax = sanitizePreferences({ advanceLeadHours: 48, advanceAlertsEnabled: false });
    assert.equal(cleanMax.advanceLeadHours, 24);
    assert.equal(cleanMax.advanceAlertsEnabled, false);
  });
});

describe('evaluateAlertDispatch (escalado, antioscilación y cooldown persistido)', () => {
  const COOLDOWN_MS = 10 * 60 * 1000;

  it('dispara solo al aparecer peligro nuevo o subir gravedad y suprime oscilación dentro del cooldown', () => {
    const t0 = 1_000_000;

    // 1. Primer evento en precaución -> dispara
    const step1 = evaluateAlertDispatch({
      severity: 'precaucion',
      hazardTypes: ['rafagas'],
      prevTrack: undefined,
      now: t0,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(step1.shouldDispatch, true);
    assert.ok(step1.nextTrack);

    // 2. Se mantiene en precaución con el mismo peligro -> suprime
    const step2 = evaluateAlertDispatch({
      severity: 'precaucion',
      hazardTypes: ['rafagas'],
      prevTrack: step1.nextTrack ?? undefined,
      now: t0 + 60_000,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(step2.shouldDispatch, false);

    // 3. Escala a peligro -> dispara
    const step3 = evaluateAlertDispatch({
      severity: 'peligro',
      hazardTypes: ['rafagas'],
      prevTrack: step2.nextTrack ?? undefined,
      now: t0 + 120_000,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(step3.shouldDispatch, true);

    // 4. Baja temporalmente a normal (oscilación) -> no dispara pero mantiene peakSeverityInWindow=peligro
    const step4 = evaluateAlertDispatch({
      severity: 'normal',
      hazardTypes: [],
      prevTrack: step3.nextTrack ?? undefined,
      now: t0 + 180_000,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(step4.shouldDispatch, false);
    assert.equal(step4.nextTrack?.peakSeverityInWindow, 'peligro');

    // 5. Vuelve a subir de normal a peligro dentro del cooldown -> suprime porque no superó el pico (peligro)
    const step5 = evaluateAlertDispatch({
      severity: 'peligro',
      hazardTypes: ['rafagas'],
      prevTrack: step4.nextTrack ?? undefined,
      now: t0 + 240_000,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(step5.shouldDispatch, false);

    // 6. Escala por encima del pico a extremo -> sí dispara
    const step6 = evaluateAlertDispatch({
      severity: 'extremo',
      hazardTypes: ['rafagas'],
      prevTrack: step5.nextTrack ?? undefined,
      now: t0 + 300_000,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(step6.shouldDispatch, true);

    // 7. Aparece un peligro nuevo en el mismo nivel -> sí dispara
    const step7 = evaluateAlertDispatch({
      severity: 'extremo',
      hazardTypes: ['rafagas', 'electrocucion'],
      prevTrack: step6.nextTrack ?? undefined,
      now: t0 + 360_000,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(step7.shouldDispatch, true);
  });

  it('conserva los tiempos de espera entre recargas al persistir en storage', () => {
    const storage = createMemoryStorage();
    const t0 = 5_000_000;

    const first = evaluateAlertDispatch({
      severity: 'peligro',
      hazardTypes: ['inundacion'],
      prevTrack: undefined,
      now: t0,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(first.shouldDispatch, true);
    assert.ok(first.nextTrack);

    savePersistedAlertTracks({ asuncion: first.nextTrack }, storage);
    assert.ok(storage.store[ALERT_COOLDOWN_STORAGE_KEY]);

    // Simula recarga de página leyendo desde storage
    const reloadedTracks = loadPersistedAlertTracks(storage);
    const afterReload = evaluateAlertDispatch({
      severity: 'peligro',
      hazardTypes: ['inundacion'],
      prevTrack: reloadedTracks.asuncion,
      now: t0 + 120_000,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(afterReload.shouldDispatch, false);

    // Si tras recarga sube a extremo, debe disparar inmediatamente
    const escalatedAfterReload = evaluateAlertDispatch({
      severity: 'extremo',
      hazardTypes: ['inundacion'],
      prevTrack: afterReload.nextTrack ?? undefined,
      now: t0 + 180_000,
      cooldownMs: COOLDOWN_MS,
    });
    assert.equal(escalatedAfterReload.shouldDispatch, true);
  });
});

describe('validateOpenMeteoResponse (validación de respuesta incompleta)', () => {
  it('rechaza payloads con cantidad de puntos incorrecta o campos obligatorios faltantes', () => {
    assert.throws(() => validateOpenMeteoResponse(null, 1), /inválida/i);
    assert.throws(() => validateOpenMeteoResponse({ error: true, reason: 'rate limit' }, 1), /rate limit/i);
    assert.throws(
      () =>
        validateOpenMeteoResponse(
          [
            {
              current: { time: '2026-12-14T15:00', temperature_2m: 30 },
              hourly: { time: ['2026-12-14T15:00'] },
              daily: { time: ['2026-12-14'] },
            },
          ],
          19
        ),
      /incompleta/i
    );
    assert.throws(
      () =>
        validateOpenMeteoResponse(
          {
            current: { time: '2026-12-14T15:00' },
            hourly: { time: ['2026-12-14T15:00'] },
            daily: { time: ['2026-12-14'] },
          },
          1
        ),
      /insuficientes/i
    );
    assert.throws(
      () =>
        validateOpenMeteoResponse(
          {
            current: { time: '2026-12-14T15:00', temperature_2m: 30 },
            hourly: { time: [] },
            daily: { time: ['2026-12-14'] },
          },
          1
        ),
      /horaria/i
    );
  });

  it('acepta respuesta completa con los puntos esperados', () => {
    const valid = validateOpenMeteoResponse(
      [
        {
          current: { time: '2026-12-14T15:00', temperature_2m: 31 },
          hourly: { time: ['2026-12-14T15:00'] },
          daily: { time: ['2026-12-14'] },
        },
      ],
      1
    );
    assert.equal(valid.length, 1);
  });
});

describe('aviso de calor solo con temperatura y preferencia alertWind', () => {
  it('emite aviso y activa sirena cuando temperature >= 41 incluso si apparentTemperature es null', () => {
    const evaluated = evaluateDepartmentHazards(
      makeRawWeather({
        temperature: 41.5,
        apparentTemperature: null,
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(evaluated.overallSeverity, 'extremo');
    assert.equal(evaluated.hazards.some((h) => h.type === 'calor_extremo'), true);

    const msg = buildPersonalizedAlertMessage(evaluated, {
      ...DEFAULT_PREFERENCES,
      monitoredDepartmentIds: [ASUNCION.id],
      sirenEnabled: true,
      autoSirenOnExtreme: true,
    });
    assert.ok(msg);
    if (!msg) throw new Error('Expected heat alert message');
    assert.ok(msg.body.includes('41.5°C'));
    assert.equal(msg.matchedHazardTypes.includes('calor_extremo'), true);
    assert.equal(msg.shouldSiren, true);
  });

  it('respeta alertWind=false y no genera aviso de ráfagas aunque superen el umbral', () => {
    const evaluated = evaluateDepartmentHazards(
      makeRawWeather({
        windGusts: 85,
      }),
      DEFAULT_PREFERENCES
    );
    const msg = buildPersonalizedAlertMessage(evaluated, {
      ...DEFAULT_PREFERENCES,
      monitoredDepartmentIds: [ASUNCION.id],
      alertWind: false,
    });
    assert.equal(msg, null);
  });
});

describe('radarFieldCanvas (visibilidad de lluvia y tormentas en vivo)', () => {
  it('asigna intensidad de tormenta severa en Limpio con código 96 y lluvia ligera', () => {
    const limpioMeta = PARAGUAY_DEPARTMENTS.find((d) => d.id === 'limpio')!;
    const centralMeta = PARAGUAY_DEPARTMENTS.find((d) => d.id === 'central')!;

    const limpio = evaluateDepartmentHazards(
      makeRawWeather({
        department: limpioMeta,
        precipitation: 0.9,
        rain: 0.43,
        weatherCode: 96,
      }),
      DEFAULT_PREFERENCES
    );
    const central = evaluateDepartmentHazards(
      makeRawWeather({
        department: centralMeta,
        precipitation: 0.3,
        rain: 0.3,
        weatherCode: 55,
      }),
      DEFAULT_PREFERENCES
    );

    const limpioScore = getNormalizedMetric(limpio, 'resumen', DEFAULT_PREFERENCES.rainThresholdMmh, DEFAULT_PREFERENCES.windGustThresholdKmh);
    assert.ok(limpioScore >= 0.8);

    const fieldAtLimpio = interpolateFieldAtLatLon(
      limpioMeta.lat,
      limpioMeta.lon,
      [limpio, central],
      'resumen',
      DEFAULT_PREFERENCES.rainThresholdMmh,
      DEFAULT_PREFERENCES.windGustThresholdKmh
    );
    assert.ok(fieldAtLimpio.value >= 0.65);
    const rgba = colorForRadarValue(fieldAtLimpio.value);
    assert.ok(rgba !== null);
    assert.ok(rgba[0] >= 220);
  });
});

function makeHourlySeries(count: number, overridesByHour: Record<number, Partial<HourlyPoint>> = {}): HourlyPoint[] {
  const list: HourlyPoint[] = [];
  for (let h = 0; h < count; h++) {
    const hourStr = String((12 + h) % 24).padStart(2, '0');
    list.push({
      time: `${hourStr}:00`,
      fullTime: `2026-12-14T${hourStr}:00`,
      temperature: 26,
      apparentTemperature: 27,
      relativeHumidity: 65,
      dewPoint: 18,
      cloudCover: 25,
      cloudCoverLow: 15,
      cloudCoverMid: 10,
      cloudCoverHigh: 0,
      pressureMsl: 1012,
      windSpeed: 12,
      windDirection: 180,
      precipitation: 0,
      precipProb: 10,
      windGusts: 20,
      cape: 150,
      uvIndex: 3,
      visibilityKm: 10,
      weatherCode: 1,
      ...overridesByHour[h],
    });
  }
  return list;
}

describe('findUpcomingDepartmentRisk (avisos con horas de anticipación)', () => {
  it('detecta tormenta severa y ráfagas a +4h cuando el presente está calmo y respeta ventana mínima >= 2h', () => {
    const hourly = makeHourlySeries(14, {
      4: {
        weatherCode: 96,
        precipitation: 18,
        windGusts: 84,
        windSpeed: 52,
        cape: 2600,
        pressureMsl: 998,
      },
    });
    const calmNow = evaluateDepartmentHazards(makeRawWeather({ hourly }), DEFAULT_PREFERENCES);
    const adv = findUpcomingDepartmentRisk(calmNow, DEFAULT_PREFERENCES);

    assert.ok(adv);
    if (!adv) throw new Error('Expected advance warning');
    assert.equal(adv.leadHours, 4);
    assert.equal(adv.arrivalTime, '16:00');
    assert.equal(adv.severity, 'extremo');
    assert.ok(adv.title.includes('AVISO ANTICIPADO CRÍTICO'));
    assert.ok(adv.title.includes('en 4h'));
    assert.equal(adv.matchedHazardTypes.includes('tormenta'), true);
    assert.equal(adv.matchedHazardTypes.includes('rafagas'), true);

    // Con advanceAlertsEnabled=false no emite aviso anticipado
    const disabled = findUpcomingDepartmentRisk(calmNow, {
      ...DEFAULT_PREFERENCES,
      advanceAlertsEnabled: false,
    });
    assert.equal(disabled, null);

    // Si evento llega a +10h y ventana configurada es 6h, no dispara aún; con 12h sí dispara
    const farStorm = evaluateDepartmentHazards(
      makeRawWeather({
        hourly: makeHourlySeries(14, {
          10: { weatherCode: 95, windGusts: 70, precipitation: 20 },
        }),
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(
      findUpcomingDepartmentRisk(farStorm, { ...DEFAULT_PREFERENCES, advanceLeadHours: 6 }),
      null
    );
    const within12h = findUpcomingDepartmentRisk(farStorm, {
      ...DEFAULT_PREFERENCES,
      advanceLeadHours: 12,
    });
    assert.ok(within12h);
    assert.equal(within12h?.leadHours, 10);
  });

  it('no duplica aviso anticipado por el mismo peligro ya activo en hora 0, pero sí si aparece peligro nuevo o escala gravedad', () => {
    const heatNowAndLater = evaluateDepartmentHazards(
      makeRawWeather({
        temperature: 39,
        apparentTemperature: 40,
        hourly: makeHourlySeries(8, {
          3: { temperature: 39.5, apparentTemperature: 40.5 },
        }),
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(findUpcomingDepartmentRisk(heatNowAndLater, DEFAULT_PREFERENCES), null);

    const heatNowStormLater = evaluateDepartmentHazards(
      makeRawWeather({
        temperature: 39,
        apparentTemperature: 40,
        hourly: makeHourlySeries(8, {
          5: { weatherCode: 96, precipitation: 22, windGusts: 88, cape: 2500 },
        }),
      }),
      DEFAULT_PREFERENCES
    );
    const escalated = findUpcomingDepartmentRisk(heatNowStormLater, DEFAULT_PREFERENCES);
    assert.ok(escalated);
    assert.equal(escalated?.leadHours, 5);
    assert.equal(escalated?.severity, 'extremo');
  });
});

describe('parseOpenMeteoItem y buildPersonalizedAlertMessage (tasa 15-min y tormenta WMO 96+)', () => {
  it('normaliza precipitación de 15 minutos (interval=900) a mm/h y retiene hasta 25 horas', () => {
    const times = Array.from({ length: 30 }, (_, idx) => {
      const day = 14 + Math.floor(idx / 24);
      const hr = String(idx % 24).padStart(2, '0');
      return `2026-12-${String(day).padStart(2, '0')}T${hr}:00`;
    });
    const zeros = Array(30).fill(0);
    const parsed = parseOpenMeteoItem(
      {
        current: {
          time: '2026-12-14T00:00',
          interval: 900,
          temperature_2m: 25,
          relative_humidity_2m: 92,
          apparent_temperature: 27,
          precipitation: 4.5,
          rain: 4.5,
          weather_code: 96,
          wind_speed_10m: 35,
          wind_gusts_10m: 68,
          wind_direction_10m: 180,
          pressure_msl: 1005,
        },
        hourly: {
          time: times,
          temperature_2m: Array(30).fill(25),
          relative_humidity_2m: Array(30).fill(90),
          apparent_temperature: Array(30).fill(27),
          dew_point_2m: Array(30).fill(22),
          cloud_cover: Array(30).fill(95),
          cloud_cover_low: Array(30).fill(80),
          cloud_cover_mid: Array(30).fill(85),
          cloud_cover_high: Array(30).fill(70),
          pressure_msl: Array(30).fill(1005),
          wind_speed_10m: Array(30).fill(30),
          wind_direction_10m: Array(30).fill(180),
          precipitation: zeros,
          precipitation_probability: zeros,
          wind_gusts_10m: Array(30).fill(45),
          cape: Array(30).fill(1400),
          uv_index: zeros,
          visibility: Array(30).fill(6000),
          weather_code: Array(30).fill(95),
        },
        daily: {
          time: ['2026-12-14'],
          temperature_2m_max: [30],
          temperature_2m_min: [22],
          precipitation_sum: [25],
          precipitation_probability_max: [90],
          wind_gusts_10m_max: [70],
          weather_code: [96],
          sunrise: ['2026-12-14T05:50'],
          sunset: ['2026-12-14T19:35'],
        },
      },
      undefined,
      ASUNCION,
      DEFAULT_PREFERENCES
    );

    assert.equal(parsed.precipitation, 18);
    assert.equal(parsed.hourly.length, 25);

    const msg = buildPersonalizedAlertMessage(parsed, DEFAULT_PREFERENCES);
    assert.ok(msg);
    assert.equal(msg?.matchedHazardTypes.includes('tormenta'), true);
    assert.equal(msg?.matchedHazardTypes.includes('inundacion'), true);
    assert.equal(msg?.shouldSiren, true);
  });

  it('reconcilia current 15-min con hourly[0] cuando está nublado y hay tormenta convectiva activa', () => {
    const times = Array.from({ length: 26 }, (_, idx) => {
      const day = 14 + Math.floor(idx / 24);
      const hr = String(idx % 24).padStart(2, '0');
      return `2026-12-${String(day).padStart(2, '0')}T${hr}:00`;
    });
    const zeros = Array(26).fill(0);
    const parsed = parseOpenMeteoItem(
      {
        current: {
          time: '2026-12-14T15:15',
          interval: 900,
          temperature_2m: 25.6,
          relative_humidity_2m: 99,
          apparent_temperature: 31,
          cloud_cover: 98,
          precipitation: 0.05,
          rain: 0.05,
          weather_code: 51,
          wind_speed_10m: 10,
          wind_gusts_10m: 34,
          wind_direction_10m: 150,
          pressure_msl: 1003,
        },
        hourly: {
          time: times,
          temperature_2m: Array(26).fill(25.6),
          relative_humidity_2m: Array(26).fill(98),
          apparent_temperature: Array(26).fill(31),
          dew_point_2m: Array(26).fill(24),
          cloud_cover: Array(26).fill(98),
          cloud_cover_low: Array(26).fill(90),
          cloud_cover_mid: Array(26).fill(90),
          cloud_cover_high: Array(26).fill(85),
          pressure_msl: Array(26).fill(1003),
          wind_speed_10m: Array(26).fill(12),
          wind_direction_10m: Array(26).fill(150),
          precipitation: times.map((_, idx) => (idx === 15 ? 3.6 : 0.2)),
          precipitation_probability: Array(26).fill(90),
          wind_gusts_10m: Array(26).fill(36),
          cape: Array(26).fill(1600),
          uv_index: zeros,
          visibility: Array(26).fill(4500),
          weather_code: times.map((_, idx) => (idx === 15 ? 96 : 51)),
        },
        daily: {
          time: ['2026-12-14'],
          temperature_2m_max: [31],
          temperature_2m_min: [23],
          precipitation_sum: [20],
          precipitation_probability_max: [95],
          wind_gusts_10m_max: [65],
          weather_code: [96],
          sunrise: ['2026-12-14T05:50'],
          sunset: ['2026-12-14T19:35'],
        },
      },
      undefined,
      ASUNCION,
      DEFAULT_PREFERENCES
    );

    assert.equal(parsed.precipitation, 3.6);
    assert.equal(parsed.weatherCode, 96);
    assert.equal(parsed.weatherLabel, 'Tormenta severa con granizo');
    assert.equal(parsed.departmentDescription.includes('sin lluvias activas'), false);
    assert.equal(parsed.departmentDescription.includes('lluvia activa de 3.6 mm/h'), true);
  });

  it('aplica consenso multi-modelo en días nublados y descarta ruido aislado con cielo despejado', () => {
    const times = Array.from({ length: 26 }, (_, idx) => {
      const day = 14 + Math.floor(idx / 24);
      const hr = String(idx % 24).padStart(2, '0');
      return `2026-12-${String(day).padStart(2, '0')}T${hr}:00`;
    });
    const baseItem = {
      current: {
        time: '2026-12-14T15:45',
        interval: 900,
        temperature_2m: 26,
        relative_humidity_2m: 92,
        apparent_temperature: 29,
        cloud_cover: 95,
        precipitation: 0.1,
        rain: 0.1,
        weather_code: 53,
        wind_speed_10m: 14,
        wind_gusts_10m: 22,
        wind_direction_10m: 160,
        pressure_msl: 1004,
      },
      hourly: {
        time: times,
        temperature_2m: Array(26).fill(26),
        relative_humidity_2m: Array(26).fill(92),
        apparent_temperature: Array(26).fill(29),
        dew_point_2m: Array(26).fill(23),
        cloud_cover: Array(26).fill(95),
        cloud_cover_low: Array(26).fill(85),
        cloud_cover_mid: Array(26).fill(85),
        cloud_cover_high: Array(26).fill(80),
        pressure_msl: Array(26).fill(1004),
        wind_speed_10m: Array(26).fill(14),
        wind_direction_10m: Array(26).fill(160),
        precipitation: Array(26).fill(0.4),
        precipitation_probability: Array(26).fill(80),
        wind_gusts_10m: Array(26).fill(24),
        cape: Array(26).fill(900),
        uv_index: Array(26).fill(1),
        visibility: Array(26).fill(6000),
        weather_code: Array(26).fill(80),
      },
      daily: {
        time: ['2026-12-14'],
        temperature_2m_max: [30],
        temperature_2m_min: [22],
        precipitation_sum: [12],
        precipitation_probability_max: [85],
        wind_gusts_10m_max: [40],
        weather_code: [80],
        sunrise: ['2026-12-14T05:50'],
        sunset: ['2026-12-14T19:35'],
      },
    };
    const iconItem = {
      current: {
        time: '2026-12-14T15:45',
        interval: 900,
        precipitation: 1.98,
        weather_code: 96,
        cloud_cover: 98,
        wind_gusts_10m: 44,
      },
      hourly: {
        time: times,
        precipitation: Array(26).fill(7.9),
        weather_code: Array(26).fill(96),
        wind_gusts_10m: Array(26).fill(44),
        cape: Array(26).fill(2400),
      },
    };

    const consensus = parseOpenMeteoItem(baseItem, undefined, ASUNCION, DEFAULT_PREFERENCES, false, [iconItem]);
    assert.equal(consensus.precipitation, 7.9);
    assert.equal(consensus.weatherCode, 96);
    assert.equal(consensus.windGusts, 44);
    assert.equal(consensus.cape, 2400);
    assert.equal(consensus.overallSeverity, 'extremo');

    const clearPrimary = {
      ...baseItem,
      current: {
        ...baseItem.current,
        cloud_cover: 15,
        precipitation: 0,
        rain: 0,
        weather_code: 0,
      },
    };
    const noisyIcon = {
      current: {
        time: '2026-12-14T15:45',
        interval: 900,
        precipitation: 0.05,
        weather_code: 51,
        cloud_cover: 20,
        wind_gusts_10m: 18,
      },
      hourly: {
        time: times,
        precipitation: Array(26).fill(0.2),
        weather_code: Array(26).fill(51),
      },
    };
    const clearResult = parseOpenMeteoItem(clearPrimary, undefined, ASUNCION, DEFAULT_PREFERENCES, false, [noisyIcon]);
    assert.equal(clearResult.precipitation, 0);
    assert.equal(clearResult.weatherCode, 0);
    assert.equal(clearResult.overallSeverity, 'normal');
  });
});

describe('goesRadarMath (mampara radar satelital GOES-19 NOAA-ERR + Banda 13)', () => {
  it('empareja timestamps de 10 minutos NOAA-ERR con la captura Banda 13 más cercana en hora PYST', () => {
    const timeline = buildGoesRadarTimeline(
      [
        '20261214.180000',
        '20261214.181000',
        '20261214.182000',
        '20261214.183000',
        '20261214.184000',
        '20261214.185000',
        '20261214.190000',
        '20261214.191000',
      ],
      ['20261214.185021', '20261214.190021', '20261214.191021'],
      7
    );
    assert.equal(timeline.length, 7);
    assert.equal(timeline[0].errTime, '20261214.181000');
    assert.equal(timeline[timeline.length - 1].errTime, '20261214.191000');
    assert.equal(timeline[timeline.length - 1].band13Time, '20261214.191021');
    const formatted = formatRealEarthTimePYST('20261214.191021');
    assert.ok(formatted?.includes('PYST'));
  });

  it('filtra yunques secos (-50..-65°C sin lluvia ERR) y detecta lluvia NOAA-ERR + topes penetrantes fríos', () => {
    // Cirro / yunque seco sin señal ERR (128..165 en Banda 13) -> null (transparente)
    assert.equal(decodeBand13ConvectiveLevel(128, 128, 128, 255), 0);
    assert.equal(decodeBand13ConvectiveLevel(150, 150, 150, 255), 0);
    assert.equal(composeGoesRadarPixel(0, 0, 0, 0, 150, 150, 150, 255), null);

    // Lluvia débil NOAA-ERR cian sobre Limpio/Asunción (incluso con tope nuboso tibio) -> Verde Doppler
    const lightRainLevel = decodeNoaaErrRainLevel(0, 220, 255, 255);
    assert.ok(lightRainLevel >= 0.22 && lightRainLevel <= 0.42);
    const lightPixel = composeGoesRadarPixel(0, 220, 255, 255, 52, 52, 52, 255);
    assert.ok(lightPixel !== null);
    assert.ok(lightPixel[1] > lightPixel[0] && lightPixel[1] > lightPixel[2]);

    // Lluvia moderada NOAA-ERR verde -> Amarillo/Lima
    const modPixel = composeGoesRadarPixel(95, 175, 0, 255, 90, 90, 90, 255);
    assert.ok(modPixel !== null);
    assert.ok(modPixel[0] >= 180 && modPixel[1] >= 180);

    // Tope penetrante extremo Banda 13 (>= 186, <-72°C) o lluvia intensa NOAA-ERR -> Rojo/Naranja
    const deepCoreLevel = decodeBand13ConvectiveLevel(186, 186, 186, 255);
    assert.ok(deepCoreLevel >= 0.78);
    const stormPixel = composeGoesRadarPixel(0, 0, 0, 0, 186, 186, 186, 255);
    assert.ok(stormPixel !== null);
    assert.ok(stormPixel[0] >= 220);

    // Lluvia torrencial NOAA-ERR rojo + Banda 13 frío -> Rojo/Magenta sólido
    const torrentialPixel = composeGoesRadarPixel(204, 0, 34, 255, 170, 170, 170, 255);
    assert.ok(torrentialPixel !== null);
    assert.ok(torrentialPixel[0] >= 225 && torrentialPixel[3] >= 225);
  });
});

import { parseRainViewerResponse } from '../src/services/openMeteoClient';
import {
  buildUnifiedGoesTimeline,
  computeBackoffMs,
  computeDataAgeInfo,
  computeFrameIntervalMs,
  isParaguayChacoLikelyUncoveredByDoppler,
  latLonToTilePixel,
  MAX_RAINVIEWER_LOOP_FRAMES,
  selectRainViewerWindow,
} from '../src/components/radar/radarLayerState';

describe('Fase 2: parseRainViewerResponse y radarLayerState', () => {
  it('parseRainViewerResponse conserva solo past (sin nowcast/isForecast) y valida campos', () => {
    const parsed = parseRainViewerResponse({
      host: 'https://tilecache.rainviewer.com',
      generated: 1797325800,
      radar: {
        past: [
          { time: 1797325200, path: '/v2/radar/abc' },
          { time: 1797325800, path: '/v2/radar/def' },
        ],
        nowcast: [{ time: 1797326400, path: '/v2/radar/dead' }],
      },
    });
    assert.equal(parsed.frames.length, 2);
    assert.equal(parsed.frames[1].path, '/v2/radar/def');
    assert.equal('isForecast' in parsed.frames[0], false);
  });

  it('buildUnifiedGoesTimeline empareja 12 cuadros (2h) entre ERR, B13, B13-GRAD y GeoColor', () => {
    const errTimes = Array.from({ length: 15 }, (_, i) => {
      const hh = String(16 + Math.floor((i * 10) / 60)).padStart(2, '0');
      const mm = String((i * 10) % 60).padStart(2, '0');
      return `20261215.${hh}${mm}00`;
    });
    const b13 = ['20261215.170021', '20261215.182021'];
    const grad = ['20261215.170521', '20261215.182021'];
    const geo = ['20261215.181021'];

    const frames = buildUnifiedGoesTimeline({
      errTimes,
      band13Times: b13,
      band13GradTimes: grad,
      geoColorTimes: geo,
      maxFrames: 12,
    });
    assert.equal(frames.length, 12);
    assert.equal(frames[0].errTime, '20261215.163000');
    assert.equal(frames[11].errTime, '20261215.182000');
    assert.equal(frames[11].band13Time, '20261215.182021');
    assert.equal(frames[11].band13GradTime, '20261215.182021');
    assert.equal(frames[11].geoColorTime, '20261215.181021');
  });

  it('computeBackoffMs, computeFrameIntervalMs y computeDataAgeInfo respetan límites y umbral', () => {
    assert.equal(computeBackoffMs(0), 2000);
    assert.equal(computeBackoffMs(2), 8000);
    assert.equal(computeBackoffMs(10), 30000);

    assert.equal(computeFrameIntervalMs(0.5), 1800);
    assert.equal(computeFrameIntervalMs(1), 900);
    assert.equal(computeFrameIntervalMs(2), 450);
    assert.equal(computeFrameIntervalMs(4), 225);

    const now = Date.UTC(2026, 11, 15, 12, 0, 0);
    const fresh = computeDataAgeInfo(now - 12 * 60_000, now, 35);
    assert.equal(fresh.ageMinutes, 12);
    assert.equal(fresh.label, 'hace 12 min');
    assert.equal(fresh.isStale, false);

    const stale = computeDataAgeInfo(now - 48 * 60_000, now, 35);
    assert.equal(stale.ageMinutes, 48);
    assert.equal(stale.isStale, true);
  });

  it('latLonToTilePixel, heurística Chaco y ventana móvil RainViewer funcionan correctamente', () => {
    const asu = latLonToTilePixel(-25.2637, -57.5759, 7, 256);
    assert.equal(asu.x, 43);
    assert.equal(asu.y, 73);
    assert.equal(isParaguayChacoLikelyUncoveredByDoppler(-25.2637, -57.5759), false);
    assert.equal(isParaguayChacoLikelyUncoveredByDoppler(-20.4667, -60.5333), true);

    const thirteen = Array.from({ length: 13 }, (_, i) => ({ time: 1700000000 + i * 600, path: `/v2/radar/${i}` }));
    const windowed = selectRainViewerWindow(thirteen);
    assert.equal(windowed.length, MAX_RAINVIEWER_LOOP_FRAMES);
    assert.equal(windowed[0].path, `/v2/radar/${13 - MAX_RAINVIEWER_LOOP_FRAMES}`);
    assert.equal(windowed[windowed.length - 1].path, '/v2/radar/12');
    assert.equal(selectRainViewerWindow(thirteen.slice(0, 3)).length, 3);
  });
});
