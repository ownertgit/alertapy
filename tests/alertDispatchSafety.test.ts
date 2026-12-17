import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  parseParaguayIsoToEpochMs,
  parseIsoWithUtcOffsetToEpochMs,
  formatParaguayTime,
} from '../src/lib/paraguayTime';
import {
  isWeatherDateStaleForAlerts,
  MAX_ALERT_DISPATCH_AGE_MS,
  evaluateStaleAlertGuard,
  decideDispatch,
} from '../src/services/alertSafetyGuard';
import { processAlertEngineCycle } from '../src/services/alertEngineCoordinator';
import { AppStatusBanners } from '../src/components/AppStatusBanners';
import { parseOpenMeteoItem } from '../src/services/openMeteoParser';
import { PARAGUAY_DEPARTMENTS } from '../src/data/paraguayRegions';
import { DEFAULT_PREFERENCES } from '../src/services/weatherUtils';
import { evaluateDepartmentHazards } from '../src/services/hazardEvaluator';

describe('P0-1: Veracidad y seguridad de alertas ante datos antiguos', () => {
  it('confirma que el umbral máximo de despacho es de 45 minutos (2700000 ms)', () => {
    assert.equal(MAX_ALERT_DISPATCH_AGE_MS, 45 * 60 * 1000);
  });

  it('parseParaguayIsoToEpochMs convierte strings ISO en hora PYT a epoch UTC exacto', () => {
    // 2026-12-14T15:00 en Paraguay (UTC-3) corresponde a las 18:00 UTC
    const epoch = parseParaguayIsoToEpochMs('2026-12-14T15:00');
    assert.ok(epoch !== null);
    assert.equal(new Date(epoch).getUTCHours(), 18);
    assert.equal(new Date(epoch).getUTCMinutes(), 0);

    // Formateado de vuelta en hora paraguaya debe devolver 15:00 PYT
    assert.equal(formatParaguayTime(epoch, { withZone: true }), '15:00 PYT');
  });

  it('isWeatherDateStaleForAlerts detecta datos frescos (<45m) y suspende ante datos viejos (>45m)', () => {
    const now = Date.now();
    const tenMinutesAgo = now - 10 * 60 * 1000;
    const fortyMinutesAgo = now - 40 * 60 * 1000;
    const fiftyMinutesAgo = now - 50 * 60 * 1000;
    const twoHoursAgo = now - 2 * 3600 * 1000;
    const oneDayAgo = now - 24 * 3600 * 1000;

    // Menor al umbral (45 min): NO está obsoleto
    assert.equal(isWeatherDateStaleForAlerts(tenMinutesAgo, now), false);
    assert.equal(isWeatherDateStaleForAlerts(fortyMinutesAgo, now), false);

    // Mayor al umbral (45 min): SÍ está obsoleto
    assert.equal(isWeatherDateStaleForAlerts(fiftyMinutesAgo, now), true);
    assert.equal(isWeatherDateStaleForAlerts(twoHoursAgo, now), true);
    assert.equal(isWeatherDateStaleForAlerts(oneDayAgo, now), true);

    // Si no hay fecha (null/undefined): debe considerarse obsoleto/bloqueado por seguridad
    assert.equal(isWeatherDateStaleForAlerts(null, now), true);
    assert.equal(isWeatherDateStaleForAlerts(undefined, now), true);
  });

  it('evaluateStaleAlertGuard bloquea el despacho automático de alertas reales cuando los datos superan 45 min', () => {
    const now = Date.now();
    const twoHoursAgo = now - 2 * 3600 * 1000;

    // Escenario 1: datos en vivo de hace 2 horas -> BLOQUEADO
    const staleLiveGuard = evaluateStaleAlertGuard({
      dataTimestampMs: twoHoursAgo,
      now,
      isSimulation: false,
    });
    assert.equal(staleLiveGuard.shouldBlockDispatch, true);
    assert.ok(staleLiveGuard.ageMinutes >= 119 && staleLiveGuard.ageMinutes <= 121);
    assert.ok(staleLiveGuard.pauseBannerMessage?.includes('Alertas automáticas en pausa'));
    assert.ok(staleLiveGuard.pauseBannerMessage?.includes('antigüedad'));

    // Escenario 2: datos en vivo frescos (hace 8 min) -> PERMITIDO
    const freshLiveGuard = evaluateStaleAlertGuard({
      dataTimestampMs: now - 8 * 60 * 1000,
      now,
      isSimulation: false,
    });
    assert.equal(freshLiveGuard.shouldBlockDispatch, false);
    assert.equal(freshLiveGuard.pauseBannerMessage, null);

    // Escenario 3: modo simulacro activo con datos antiguos -> PERMITIDO (los simulacros no se bloquean por hora)
    const simGuard = evaluateStaleAlertGuard({
      dataTimestampMs: twoHoursAgo,
      now,
      isSimulation: true,
    });
    assert.equal(simGuard.shouldBlockDispatch, false);
  });

  it('impide disparar alerta crítica (sirena / notificación) si los datos provienen de una tormenta de hace más de 45 min', () => {
    const now = Date.now();
    const stormThreeHoursAgo = now - 3 * 3600 * 1000;

    const guard = evaluateStaleAlertGuard({
      dataTimestampMs: stormThreeHoursAgo,
      now,
      isSimulation: false,
    });

    assert.equal(guard.shouldBlockDispatch, true);
    assert.ok(guard.ageMinutes >= 179 && guard.ageMinutes <= 181);
    assert.ok(guard.pauseBannerMessage?.includes('Alertas automáticas en pausa'));

    // Simulamos la decisión de despacho en el hook:
    // aunque la severidad sea extrema, si shouldBlockDispatch es true, el despacho real DEBE cancelarse
    const canDispatchLiveAlert = !guard.shouldBlockDispatch;
    assert.equal(canDispatchLiveAlert, false);
  });

  it('P0-3: aplica una regla única y consistente ante fechas futuras (>15 min) entre isWeatherDateStaleForAlerts y evaluateStaleAlertGuard', () => {
    const now = Date.now();
    const slightFuture = now + 5 * 60 * 1000; // +5 min (desfase menor de reloj permitido)
    const farFuture = now + 30 * 60 * 1000; // +30 min (fecha futura inválida >15 min)

    assert.equal(isWeatherDateStaleForAlerts(slightFuture, now), false);
    const slightGuard = evaluateStaleAlertGuard({ dataTimestampMs: slightFuture, now, isSimulation: false });
    assert.equal(slightGuard.shouldBlockDispatch, false);

    assert.equal(isWeatherDateStaleForAlerts(farFuture, now), true);
    const farGuard = evaluateStaleAlertGuard({ dataTimestampMs: farFuture, now, isSimulation: false });
    assert.equal(farGuard.shouldBlockDispatch, true);
    assert.ok(farGuard.pauseBannerMessage?.includes('Alertas automáticas en pausa'));
  });
});

describe('P0-2: Conversión horaria robusta con utc_offset_seconds', () => {
  it('usa utc_offset_seconds cuando difiere de -3 h (-10800 s) sin asumir offset fijo', () => {
    // Escenario: el proveedor tiene tzdata en UTC-4 (-14400 s) y emite 14:00 local,
    // que en realidad corresponde a las 18:00 UTC (15:00 PYT real).
    const epochUtcMinus4 = parseIsoWithUtcOffsetToEpochMs('2026-12-14T14:00', -14400);
    assert.equal(epochUtcMinus4, Date.UTC(2026, 11, 14, 18, 0, 0));

    // Respuesta simulada de Open-Meteo con utc_offset_seconds = -14400
    const mockOpenMeteoItem: Record<string, unknown> = {
      utc_offset_seconds: -14400,
      current: {
        time: '2026-12-14T14:00',
        temperature_2m: 31,
        wind_gusts_10m: 85,
        weather_code: 95,
      },
      hourly: {
        time: ['2026-12-14T14:00', '2026-12-14T15:00'],
        temperature_2m: [31, 30],
        wind_gusts_10m: [85, 70],
        weather_code: [95, 80],
      },
      daily: {
        time: ['2026-12-14'],
        temperature_2m_max: [34],
        temperature_2m_min: [22],
        sunrise: ['2026-12-14T05:00'],
        sunset: ['2026-12-14T18:30'],
      },
    };

    const parsed = parseOpenMeteoItem(
      mockOpenMeteoItem,
      undefined,
      PARAGUAY_DEPARTMENTS[0],
      DEFAULT_PREFERENCES
    );

    assert.equal(parsed.dataTimestampMs, Date.UTC(2026, 11, 14, 18, 0, 0));

    // 10 minutos después (18:10 UTC), el guard debe ver 10 min de edad, NO 70 min
    const now10mLater = Date.UTC(2026, 11, 14, 18, 10, 0);
    const guard = evaluateStaleAlertGuard({
      dataTimestampMs: parsed.dataTimestampMs,
      now: now10mLater,
      isSimulation: false,
    });
    assert.equal(guard.shouldBlockDispatch, false);
    assert.equal(guard.ageMinutes, 10);
  });
});

describe('P0-1 Integración: decideDispatch + processAlertEngineCycle + AppStatusBanners', () => {
  it('decideDispatch bloquea toast, push y sirena con datos >45 min o caché obsoleta y conserva track sin cooldown fantasma', () => {
    const now = Date.now();
    const res = decideDispatch({
      severity: 'extremo',
      hazardTypes: ['tornado', 'rafagas'],
      dataTimestampMs: now - 3 * 3600 * 1000,
      isSimulation: false,
      isStale: false,
      prevTrack: undefined,
      now,
      cooldownMs: 10 * 60 * 1000,
      sirenEnabled: true,
      autoSirenOnExtreme: true,
      pushEnabled: true,
      pushPermissionGranted: true,
      shouldSiren: true,
    });

    assert.equal(res.shouldDispatchToast, false);
    assert.equal(res.shouldDispatchPush, false);
    assert.equal(res.shouldDispatchSiren, false);
    assert.equal(res.isSuspendedDueToStale, true);
    assert.ok(res.pauseBannerMessage?.includes('Alertas automáticas en pausa'));
    assert.equal(res.nextTrack, null);
  });

  it('no llama a sirenAudio.start ni sendBrowserPushNotification con tormenta extrema de hace 3 horas y muestra banner de pausa manteniendo visible la alerta en pantalla', async () => {
    const now = Date.UTC(2026, 11, 14, 19, 0, 0);
    const threeHoursAgo = now - 3 * 3600 * 1000;

    const dept = PARAGUAY_DEPARTMENTS[0]; // Asunción (monitoreado por defecto)
    const prefs = {
      ...DEFAULT_PREFERENCES,
      monitoredDepartmentIds: [dept.id],
      pushEnabled: true,
      sirenEnabled: true,
      autoSirenOnExtreme: true,
    };

    const rawSevereDept = evaluateDepartmentHazards(
      {
        department: dept,
        timestamp: '2026-12-14T13:00',
        dataTimestampMs: threeHoursAgo,
        modelRunTime: 'Corrida Open-Meteo: 13:00 PYT',
        temperature: 29,
        apparentTemperature: 32,
        relativeHumidity: 90,
        dewPoint: 27,
        precipitation: 42,
        rain: 42,
        weatherCode: 99,
        weatherLabel: 'Tormenta con granizo',
        cloudCover: 100,
        cloudCoverLow: 80,
        cloudCoverMid: 90,
        cloudCoverHigh: 100,
        surfacePressure: 998,
        pressureMsl: 999,
        pressureTrend3h: -4.5,
        windSpeed: 65,
        windGusts: 95,
        windDirection: 180,
        cape: 2800,
        uvIndex: 1,
        visibilityKm: 1.5,
        usAqi: 30,
        pm25: 8,
        pm10: 12,
        airQualityAvailable: true,
        rain6hAccumulated: 75,
        hourly: [],
        daily: [],
        isSimulated: false,
        isServedFromStaleCache: false,
      },
      prefs
    );

    assert.equal(rawSevereDept.overallSeverity, 'extremo');

    let sirenCalls = 0;
    let pushCalls = 0;
    let toastCalls = 0;
    const tracks = {};

    const cycleResult = await processAlertEngineCycle(
      {
        departments: [rawSevereDept],
        prefs,
        isSimMode: false,
        tracks,
        pushPermission: 'granted',
        now,
        lastManualSirenAt: 0,
      },
      {
        sendPush: async () => {
          pushCalls += 1;
          return true;
        },
        startSiren: () => {
          sirenCalls += 1;
        },
        onToast: () => {
          toastCalls += 1;
        },
        onAppendLog: () => {},
        saveTracks: () => {},
      }
    );

    assert.equal(sirenCalls, 0, 'No debe sonar la sirena con datos de hace 3 horas');
    assert.equal(pushCalls, 0, 'No debe enviar push con datos de hace 3 horas');
    assert.equal(toastCalls, 0, 'No debe disparar toast automático con datos de hace 3 horas');
    assert.ok(cycleResult.pauseBannerMessage?.includes('Alertas automáticas en pausa'));

    // Verifica que AppStatusBanners renderiza el banner de pausa Y mantiene visible la alerta extrema en pantalla
    const html = renderToStaticMarkup(
      React.createElement(AppStatusBanners, {
        staleWarning: null,
        staleAlertsBanner: cycleResult.pauseBannerMessage,
        isOnline: true,
        sirenBlocked: false,
        onUnlockAudio: () => {},
        extremeMonitoredDepts: [rawSevereDept],
        advanceWarnings: [],
        sirenPlaying: false,
        simulation: null,
        onOpenProtocols: () => {},
        onStopSiren: () => {},
        onToggleSiren: () => {},
        toastNotice: null,
        onCloseToast: () => {},
        errorMsg: null,
        onRetry: () => {},
      })
    );

    assert.ok(html.includes('Alertas automáticas en pausa'));
    assert.ok(html.includes(`Alerta Activa en ${dept.name}`));
  });

  it('permite sirena y push con datos frescos (<45 min) y bloquea cuando isServedFromStaleCache=true', async () => {
    const now = Date.UTC(2026, 11, 14, 19, 0, 0);
    const fiveMinAgo = now - 5 * 60 * 1000;
    const dept = PARAGUAY_DEPARTMENTS[0];
    const prefs = {
      ...DEFAULT_PREFERENCES,
      monitoredDepartmentIds: [dept.id],
      pushEnabled: true,
      sirenEnabled: true,
      autoSirenOnExtreme: true,
    };

    const baseInput = {
      department: dept,
      timestamp: '2026-12-14T15:55',
      modelRunTime: 'Corrida Open-Meteo: 15:55 PYT',
      temperature: 29,
      apparentTemperature: 32,
      relativeHumidity: 90,
      dewPoint: 27,
      precipitation: 42,
      rain: 42,
      weatherCode: 99,
      weatherLabel: 'Tormenta con granizo',
      cloudCover: 100,
      cloudCoverLow: 80,
      cloudCoverMid: 90,
      cloudCoverHigh: 100,
      surfacePressure: 998,
      pressureMsl: 999,
      pressureTrend3h: -4.5,
      windSpeed: 65,
      windGusts: 95,
      windDirection: 180,
      cape: 2800,
      uvIndex: 1,
      visibilityKm: 1.5,
      usAqi: 30,
      pm25: 8,
      pm10: 12,
      airQualityAvailable: true,
      rain6hAccumulated: 75,
      hourly: [],
      daily: [],
      isSimulated: false,
    };

    // Caso A: Caché obsoleta del SW aunque el timestamp sea reciente -> BLOQUEADO
    const swStaleDept = evaluateDepartmentHazards(
      { ...baseInput, dataTimestampMs: fiveMinAgo, isServedFromStaleCache: true },
      prefs
    );
    let sirenCalls = 0;
    let pushCalls = 0;
    await processAlertEngineCycle(
      {
        departments: [swStaleDept],
        prefs,
        isSimMode: false,
        tracks: {},
        pushPermission: 'granted',
        now,
        lastManualSirenAt: 0,
      },
      {
        sendPush: async () => {
          pushCalls += 1;
          return true;
        },
        startSiren: () => {
          sirenCalls += 1;
        },
        onToast: () => {},
        onAppendLog: () => {},
        saveTracks: () => {},
      }
    );
    assert.equal(sirenCalls, 0);
    assert.equal(pushCalls, 0);

    // Caso B: Datos frescos de red (hace 5 min, isServedFromStaleCache=false) -> PERMITIDO
    const freshDept = evaluateDepartmentHazards(
      { ...baseInput, dataTimestampMs: fiveMinAgo, isServedFromStaleCache: false },
      prefs
    );
    const freshResult = await processAlertEngineCycle(
      {
        departments: [freshDept],
        prefs,
        isSimMode: false,
        tracks: {},
        pushPermission: 'granted',
        now,
        lastManualSirenAt: 0,
      },
      {
        sendPush: async () => {
          pushCalls += 1;
          return true;
        },
        startSiren: () => {
          sirenCalls += 1;
        },
        onToast: () => {},
        onAppendLog: () => {},
        saveTracks: () => {},
      }
    );
    assert.equal(sirenCalls, 1);
    assert.equal(pushCalls, 1);
    assert.equal(freshResult.isSuspendedDueToStale, false);
    assert.equal(freshResult.pauseBannerMessage, null);
  });
});


