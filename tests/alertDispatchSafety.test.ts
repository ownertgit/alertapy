import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseParaguayIsoToEpochMs,
  formatParaguayTime,
} from '../src/lib/paraguayTime';
import {
  isWeatherDateStaleForAlerts,
  MAX_ALERT_DISPATCH_AGE_MS,
  evaluateStaleAlertGuard,
} from '../src/services/alertSafetyGuard';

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
});

