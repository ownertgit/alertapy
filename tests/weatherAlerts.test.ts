import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PARAGUAY_DEPARTMENTS } from '../src/data/paraguayRegions';
import { evaluateDepartmentHazards, type RawDepartmentWeather } from '../src/services/hazardEvaluator';
import { DEFAULT_PREFERENCES } from '../src/services/weatherUtils';
import { buildPersonalizedAlertMessage } from '../src/services/pushService';

const ASUNCION = PARAGUAY_DEPARTMENTS[0];

function makeRawWeather(overrides: Partial<RawDepartmentWeather> = {}): RawDepartmentWeather {
  return {
    department: ASUNCION,
    timestamp: '2026-12-14T15:00',
    modelRunTime: 'Corrida Open-Meteo: 15:00 PYT',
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

describe('evaluateDepartmentHazards', () => {
  it('devuelve severidad sin_datos y etiquetas nulas cuando todas las métricas faltan', () => {
    const res = evaluateDepartmentHazards(
      makeRawWeather({
        temperature: null,
        apparentTemperature: null,
        pressureMsl: null,
        surfacePressure: null,
        windSpeed: null,
        windGusts: null,
        precipitation: null,
        rain: null,
        weatherCode: null,
        uvIndex: null,
        visibilityKm: null,
        cape: null,
        usAqi: null,
        pm25: null,
        pm10: null,
        airQualityAvailable: false,
      }),
      DEFAULT_PREFERENCES
    );

    assert.equal(res.overallSeverity, 'sin_datos');
    assert.equal(res.hazards.length, 0);
    assert.equal(res.electrocutionRiskScore, null);
    assert.equal(res.electrocutionRiskLabel, 'Sin datos');
    assert.equal(res.airQualityLabel, 'No disponible');
  });

  it('mantiene calidad de aire como No disponible cuando airQualityAvailable es false', () => {
    const res = evaluateDepartmentHazards(
      makeRawWeather({ airQualityAvailable: false, usAqi: null, pm25: null, pm10: null }),
      DEFAULT_PREFERENCES
    );
    assert.equal(res.airQualityLabel, 'No disponible');
    assert.equal(res.overallSeverity, 'normal');
  });

  it('respeta exactamente el umbral de ráfagas de viento configurado', () => {
    const below = evaluateDepartmentHazards(
      makeRawWeather({ windGusts: DEFAULT_PREFERENCES.windGustThresholdKmh - 1 }),
      DEFAULT_PREFERENCES
    );
    assert.equal(below.hazards.some((h) => h.type === 'rafagas' && h.severity === 'peligro'), false);

    const atThreshold = evaluateDepartmentHazards(
      makeRawWeather({ windGusts: DEFAULT_PREFERENCES.windGustThresholdKmh }),
      DEFAULT_PREFERENCES
    );
    assert.equal(atThreshold.hazards.some((h) => h.type === 'rafagas' && h.severity === 'peligro'), true);
    assert.equal(atThreshold.overallSeverity, 'peligro');
  });

  it('eleva riesgo estimado de electrocución extremo con lluvia intensa, ráfagas fuertes y tormenta', () => {
    const res = evaluateDepartmentHazards(
      makeRawWeather({
        precipitation: 18,
        windGusts: 72,
        weatherCode: 95,
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(res.electrocutionRiskLabel, 'Crítico');
    assert.ok((res.electrocutionRiskScore ?? 0) >= 75);
    assert.equal(res.overallSeverity, 'extremo');
    assert.equal(res.hazards.some((h) => h.type === 'electrocucion' && h.severity === 'extremo'), true);
  });

  it('detecta riesgo estimado de tornado extremo con CAPE alto, ráfagas >=80 y tormenta activa', () => {
    const res = evaluateDepartmentHazards(
      makeRawWeather({
        cape: 2600,
        windGusts: 88,
        weatherCode: 96,
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(res.tornadoPotentialLabel, 'Extremo');
    assert.equal(res.hazards.some((h) => h.type === 'tornado' && h.severity === 'extremo'), true);
  });
});

describe('buildPersonalizedAlertMessage', () => {
  it('prefija [SIMULACRO] en título y cuerpo y desactiva la sirena automática cuando isSimulated=true', () => {
    const evaluated = evaluateDepartmentHazards(
      makeRawWeather({
        precipitation: 35,
        windGusts: 95,
        weatherCode: 99,
        isSimulated: true,
      }),
      DEFAULT_PREFERENCES
    );

    const msg = buildPersonalizedAlertMessage(evaluated, {
      ...DEFAULT_PREFERENCES,
      monitoredDepartmentIds: [ASUNCION.id],
      sirenEnabled: true,
      autoSirenOnExtreme: true,
    });

    assert.ok(msg);
    if (!msg) throw new Error('Expected alert message');
    assert.ok(msg.title.startsWith('[SIMULACRO] '));
    assert.ok(msg.body.startsWith('[SIMULACRO] '));
    assert.equal(msg.shouldSiren, false);
  });

  it('no emite aviso para departamentos fuera de monitoredDepartmentIds', () => {
    const evaluated = evaluateDepartmentHazards(
      makeRawWeather({ windGusts: 95, precipitation: 30, weatherCode: 95 }),
      DEFAULT_PREFERENCES
    );
    const msg = buildPersonalizedAlertMessage(evaluated, {
      ...DEFAULT_PREFERENCES,
      monitoredDepartmentIds: ['alto_parana'],
    });
    assert.equal(msg, null);
  });
});
