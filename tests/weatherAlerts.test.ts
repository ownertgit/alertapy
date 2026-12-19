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

  it('P1-6: mantiene umbrales de viento estrictamente monótonos (warn < danger < extreme) en todo el rango 35..120 km/h', () => {
    for (let threshold = 35; threshold <= 120; threshold += 5) {
      const prefs = { ...DEFAULT_PREFERENCES, windGustThresholdKmh: threshold };

      // 1 km/h por debajo de danger: debe ser alcanzable el nivel precaucion (nunca quedarse en normal)
      const justBelowDanger = evaluateDepartmentHazards(
        makeRawWeather({ windGusts: threshold - 1, weatherCode: 1, precipitation: 0 }),
        prefs
      );
      const warnHazard = justBelowDanger.hazards.find((h) => h.type === 'rafagas');
      assert.equal(
        warnHazard?.severity,
        'precaucion',
        `Con umbral=${threshold}, ráfaga=${threshold - 1} debería ser 'precaucion' y fue '${warnHazard?.severity ?? 'normal'}'`
      );

      // Exactamente en danger: debe ser peligro
      const atDanger = evaluateDepartmentHazards(
        makeRawWeather({ windGusts: threshold, weatherCode: 1, precipitation: 0 }),
        prefs
      );
      const dangerHazard = atDanger.hazards.find((h) => h.type === 'rafagas');
      assert.equal(
        dangerHazard?.severity,
        'peligro',
        `Con umbral=${threshold}, ráfaga=${threshold} debería ser 'peligro' y fue '${dangerHazard?.severity ?? 'normal'}'`
      );

      // Si threshold >= 115, 115 NO debe disparar extremo por debajo de danger
      if (threshold > 115) {
        const belowHighDanger = evaluateDepartmentHazards(
          makeRawWeather({ windGusts: 115, weatherCode: 1, precipitation: 0 }),
          prefs
        );
        const h115 = belowHighDanger.hazards.find((h) => h.type === 'rafagas');
        assert.notEqual(
          h115?.severity,
          'extremo',
          `Con umbral=${threshold}, ráfaga=115 no debe marcar 'extremo' antes de alcanzar danger`
        );
      }

      // En extreme (max(85, threshold + 20)): debe ser extremo
      const extremeVal = Math.max(85, threshold + 20);
      const atExtreme = evaluateDepartmentHazards(
        makeRawWeather({ windGusts: extremeVal, weatherCode: 1, precipitation: 0 }),
        prefs
      );
      const extremeHazard = atExtreme.hazards.find((h) => h.type === 'rafagas');
      assert.equal(
        extremeHazard?.severity,
        'extremo',
        `Con umbral=${threshold}, ráfaga=${extremeVal} debería ser 'extremo' y fue '${extremeHazard?.severity ?? 'normal'}'`
      );
    }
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

  it('P1-7: degrada riesgo estimado de tornado a Elevado/peligro cuando faltan variables en altura', () => {
    const res = evaluateDepartmentHazards(
      makeRawWeather({
        cape: 2600,
        windGusts: 88,
        weatherCode: 96,
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(res.tornadoPotentialLabel, 'Elevado');
    const tornadoHazard = res.hazards.find((h) => h.type === 'tornado');
    assert.ok(tornadoHazard);
    assert.equal(tornadoHazard.severity, 'peligro');
    assert.match(tornadoHazard.label, /estimado/i);
    assert.match(tornadoHazard.summary, /resoluci[oó]n|estimado/i);
    // La tormenta con granizo WMO 96 sigue marcando extremo por su propia regla
    assert.equal(res.hazards.some((h) => h.type === 'tormenta' && h.severity === 'extremo'), true);
  });

  it('P1-7: eleva riesgo estimado de tornado a Extremo/extremo con corroboración fuerte en altura (LI, CIN y cizalladura)', () => {
    const res = evaluateDepartmentHazards(
      makeRawWeather({
        cape: 2600,
        windGusts: 88,
        weatherCode: 96,
        liftedIndex: -7,
        convectiveInhibition: 40,
        windShear850To500Kmh: 45,
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(res.tornadoPotentialLabel, 'Extremo');
    const tornadoHazard = res.hazards.find((h) => h.type === 'tornado');
    assert.ok(tornadoHazard);
    assert.equal(tornadoHazard.severity, 'extremo');
    assert.match(tornadoHazard.label, /estimado/i);
  });

  it('P1-7: evita Extremo cuando CIN inhibe la convección o la cizalladura 850-500 hPa es débil', () => {
    const cappedRes = evaluateDepartmentHazards(
      makeRawWeather({
        cape: 2600,
        windGusts: 88,
        weatherCode: 96,
        liftedIndex: -7,
        convectiveInhibition: 180,
        windShear850To500Kmh: 45,
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(cappedRes.tornadoPotentialLabel, 'Elevado');
    assert.equal(cappedRes.hazards.find((h) => h.type === 'tornado')?.severity, 'peligro');

    const lowShearRes = evaluateDepartmentHazards(
      makeRawWeather({
        cape: 2600,
        windGusts: 88,
        weatherCode: 96,
        liftedIndex: -7,
        convectiveInhibition: 40,
        windShear850To500Kmh: 20,
      }),
      DEFAULT_PREFERENCES
    );
    assert.equal(lowShearRes.tornadoPotentialLabel, 'Elevado');
    assert.equal(lowShearRes.hazards.find((h) => h.type === 'tornado')?.severity, 'peligro');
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
