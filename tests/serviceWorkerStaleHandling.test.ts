import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePayloadDataAgeMs,
  inspectServiceWorkerResponseFreshness,
} from '../src/services/alertSafetyGuard';

describe('P0-2: Detección de respuestas obsoletas del Service Worker y cálculo de edad real', () => {
  it('parsePayloadDataAgeMs calcula la edad del dato desde current.time y no desde la hora local de fetch', () => {
    // Escenario: el reloj del sistema está en las 16:00 (epoch)
    // pero el payload de Open-Meteo contiene current.time = "2026-12-14T14:30" (hace 90 min)
    const baseNow = Date.UTC(2026, 11, 14, 19, 0, 0); // 16:00 PYT
    const payloadTimeIso = '2026-12-14T14:30'; // 14:30 PYT

    const ageMs = parsePayloadDataAgeMs(payloadTimeIso, baseNow);
    assert.ok(ageMs !== null);
    assert.equal(ageMs, 90 * 60 * 1000); // Exactamente 90 minutos de edad real
  });

  it('inspectServiceWorkerResponseFreshness detecta cabecera x-alertapy-stale y advierte obsolescencia', () => {
    const baseNow = Date.UTC(2026, 11, 14, 19, 0, 0); // 16:00 PYT

    // 1. Respuesta en vivo normal de la red (fresca, sin cabecera stale)
    const freshHeaders = new Headers({
      'content-type': 'application/json',
    });
    const freshCheck = inspectServiceWorkerResponseFreshness(
      freshHeaders,
      '2026-12-14T15:50', // 10 min de antigüedad
      baseNow
    );
    assert.equal(freshCheck.isServedFromStaleCache, false);
    assert.equal(freshCheck.dataAgeMinutes, 10);
    assert.equal(freshCheck.staleWarningText, null);

    // 2. Respuesta servida desde fallback de Service Worker (con cabecera x-alertapy-stale: true)
    const staleSwHeaders = new Headers({
      'content-type': 'application/json',
      'x-alertapy-stale': 'true',
      'x-alertapy-cached-at': String(baseNow - 65 * 60 * 1000),
    });
    const staleCheck = inspectServiceWorkerResponseFreshness(
      staleSwHeaders,
      '2026-12-14T14:50', // 70 min de antigüedad
      baseNow
    );
    assert.equal(staleCheck.isServedFromStaleCache, true);
    assert.equal(staleCheck.dataAgeMinutes, 70);
    assert.ok(staleCheck.staleWarningText?.includes('Caché sin conexión'));
    assert.ok(staleCheck.staleWarningText?.includes('70 min'));
  });
});
