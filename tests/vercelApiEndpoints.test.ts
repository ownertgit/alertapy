import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PARAGUAY_DEPARTMENTS } from '../src/data/paraguayRegions';

describe('Vercel zero-config API endpoints (/api/*)', () => {
  it('vercel.json excluye /api/ del rewrite SPA y aplica nosniff', () => {
    const cfg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')) as {
      rewrites: Array<{ source: string }>;
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    assert.ok(cfg.rewrites[0]?.source.includes('api/'));
    const apiHeaders = cfg.headers.find((h) => h.source === '/api/(.*)');
    assert.ok(apiHeaders);
    assert.ok(
      apiHeaders.headers.some((h) => h.key === 'X-Content-Type-Options' && h.value === 'nosniff')
    );
  });

  it('los tres endpoints /api/* configuran Cache-Control s-maxage y stale-while-revalidate', () => {
    const radarCode = fs.readFileSync(path.resolve(process.cwd(), 'api/radar-snapshot.ts'), 'utf8');
    const satCode = fs.readFileSync(path.resolve(process.cwd(), 'api/realearth-snapshot.ts'), 'utf8');
    const weatherCode = fs.readFileSync(path.resolve(process.cwd(), 'api/weather-snapshot.ts'), 'utf8');

    assert.ok(radarCode.includes('s-maxage=120, stale-while-revalidate=300'));
    assert.ok(radarCode.includes("rainviewer.com"));
    assert.ok(satCode.includes('s-maxage=180, stale-while-revalidate=300'));
    assert.ok(satCode.includes('ALLOWED_PRODUCTS'));
    assert.ok(weatherCode.includes('s-maxage=180, stale-while-revalidate=600'));
  });

  it('api/weather-snapshot.ts mantiene exactamente las mismas 19 coordenadas que PARAGUAY_DEPARTMENTS', () => {
    const weatherCode = fs.readFileSync(path.resolve(process.cwd(), 'api/weather-snapshot.ts'), 'utf8');
    const matches = Array.from(
      weatherCode.matchAll(/\[\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*\]/g)
    ).map((m) => [Number(m[1]), Number(m[2])]);

    assert.equal(matches.length, PARAGUAY_DEPARTMENTS.length);
    for (let i = 0; i < PARAGUAY_DEPARTMENTS.length; i += 1) {
      assert.equal(matches[i][0], PARAGUAY_DEPARTMENTS[i].lat);
      assert.equal(matches[i][1], PARAGUAY_DEPARTMENTS[i].lon);
    }
  });

  it('los endpoints /api/* aplican strict GET, no-store en errores y validación antes de cachear en CDN', () => {
    const radarCode = fs.readFileSync(path.resolve(process.cwd(), 'api/radar-snapshot.ts'), 'utf8');
    const satCode = fs.readFileSync(path.resolve(process.cwd(), 'api/realearth-snapshot.ts'), 'utf8');
    const weatherCode = fs.readFileSync(path.resolve(process.cwd(), 'api/weather-snapshot.ts'), 'utf8');

    for (const code of [radarCode, satCode, weatherCode]) {
      assert.ok(code.includes("req.method !== 'GET'"));
      assert.ok(code.includes("res.setHeader('Cache-Control', 'no-store')"));
      assert.ok(code.includes("res.setHeader('X-Content-Type-Options', 'nosniff')"));
    }
    assert.ok(satCode.includes('SAFE_TIME_TOKEN_REGEX'));
    assert.ok(satCode.includes('Empty RealEarth timestamps'));
    assert.ok(weatherCode.includes('isValidForecastItem'));
    assert.ok(weatherCode.includes('forecast.every(isValidForecastItem)'));
  });

  it('firestoreSyncService evita índice compuesto en alertHistory y firestore.rules valida listas por producto', () => {
    const syncCode = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/firestoreSyncService.ts'),
      'utf8'
    );
    assert.ok(!syncCode.includes("orderBy('createdAt', 'desc')"));
    assert.ok(syncCode.includes('rows.sort((a, b) => b.createdAtMs - a.createdAtMs)'));

    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.ok(rules.includes('isValidProductTimesList'));
    assert.ok(rules.includes("matches('^/[^/].*')"));
  });
});
