import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseRainViewerResponse } from '../src/services/openMeteoClient';
import {
  ALERT_COOLDOWN_STORAGE_KEY,
  loadPersistedAlertTracks,
} from '../src/services/alertDispatchState';

describe('Auditoría completa: CSP, validación externa y saneo de almacenamiento', () => {
  it('vercel.json permite worker-src blob: para el worker de radar y excluye badge PNG de rewrites', () => {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8');
    const cfg = JSON.parse(raw) as {
      rewrites: Array<{ source: string }>;
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };

    const cspHeader = cfg.headers
      .flatMap((h) => h.headers)
      .find((h) => h.key === 'Content-Security-Policy');
    assert.ok(cspHeader, 'Debe existir Content-Security-Policy');
    assert.ok(cspHeader.value.includes("worker-src 'self' blob:"));
    assert.ok(cspHeader.value.includes("script-src 'self'"));
    assert.ok(cspHeader.value.includes("frame-ancestors 'none'"));

    const rewrite = cfg.rewrites[0]?.source ?? '';
    assert.ok(rewrite.includes('notification-badge-96x96'));
    assert.ok(rewrite.includes('offline\\.js'));
  });

  it('parseRainViewerResponse rechaza hosts y paths inseguros o externos', () => {
    const untrusted = parseRainViewerResponse({
      host: 'https://rainviewer.com.evil.example',
      radar: {
        past: [
          { time: 1700000000, path: '//evil.example/x' },
          { time: 1700000300, path: 'javascript:alert(1)' },
          { time: 1700000600, path: '/v2/radar/1700000600' },
        ],
      },
    });
    assert.equal(untrusted.host, 'https://tilecache.rainviewer.com');
    assert.equal(untrusted.frames.length, 1);
    assert.equal(untrusted.frames[0].path, '/v2/radar/1700000600');

    const valid = parseRainViewerResponse({
      host: 'https://tilecache.rainviewer.com',
      radar: { past: [{ time: 1700000600, path: '/v2/radar/1700000600' }] },
    });
    assert.equal(valid.host, 'https://tilecache.rainviewer.com');

    const httpDowngrade = parseRainViewerResponse({
      host: 'http://tilecache.rainviewer.com',
      radar: { past: [] },
    });
    assert.equal(httpDowngrade.host, 'https://tilecache.rainviewer.com');
  });

  it('loadPersistedAlertTracks descarta registros corruptos y sanea arrays/mapas', () => {
    const storageMap = new Map<string, string>();
    storageMap.set(
      ALERT_COOLDOWN_STORAGE_KEY,
      JSON.stringify({
        bad_null: null,
        bad_primitive: 'oops',
        bad_ts: { lastSeverity: 'extremo', peakSeverityInWindow: 'extremo', lastDispatchedAt: 'nan' },
        asuncion: {
          lastSeverity: 'peligro',
          peakSeverityInWindow: 'extremo',
          activeHazards: ['tormenta', 123, null],
          hazardLastDispatchedAt: null,
          lastDispatchedAt: 1700000000000,
        },
      })
    );
    const loaded = loadPersistedAlertTracks({
      getItem: (k) => storageMap.get(k) ?? null,
      setItem: (k, v) => {
        storageMap.set(k, v);
      },
    });

    assert.equal(loaded.bad_null, undefined);
    assert.equal(loaded.bad_primitive, undefined);
    assert.equal(loaded.bad_ts, undefined);
    assert.deepEqual(loaded.asuncion, {
      lastSeverity: 'peligro',
      peakSeverityInWindow: 'extremo',
      activeHazards: ['tormenta'],
      hazardLastDispatchedAt: {},
      lastDispatchedAt: 1700000000000,
    });
  });

  it('radarFieldCache rechaza promesas pendientes al terminar el worker (sin cuelgues)', () => {
    const code = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/radar/radarFieldCache.ts'),
      'utf8'
    );
    assert.ok(code.includes('URL.revokeObjectURL(blobUrl)'));
    assert.ok(code.includes('entry.reject(err)'));
  });
});
