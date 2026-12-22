import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAlertHistoryDoc,
  buildPreferencesDoc,
  buildPushSubscriptionDoc,
  buildRadarSnapshotDoc,
  buildRealEarthSnapshotDoc,
  derivePushSubscriptionId,
  isFreshSnapshot,
  sanitizeRadarSnapshotPayload,
  sanitizeRealEarthSnapshotPayload,
} from '../src/services/firestoreSchemaHelpers';
import { DEFAULT_PREFERENCES } from '../src/services/weatherUtils';

describe('Firestore schema helpers y reglas de seguridad', () => {
  it('valida y rechaza hosts/rutas inseguros en radarSnapshots', () => {
    const valid = sanitizeRadarSnapshotPayload({
      snapshotType: 'radar',
      host: 'https://tilecache.rainviewer.com',
      generated: 1700000000,
      frames: [
        { time: 1700000000, path: '/v2/radar/1700000000' },
        { time: 1700000300, path: '//evil.example/x' },
      ],
    });
    assert.ok(valid);
    assert.equal(valid.frames.length, 1);
    assert.equal(valid.host, 'https://tilecache.rainviewer.com');

    const evilHost = sanitizeRadarSnapshotPayload({
      snapshotType: 'radar',
      host: 'https://rainviewer.com.evil.example',
      frames: [{ time: 1700000000, path: '/v2/radar/1700000000' }],
    });
    assert.equal(evilHost, null);

    const built = buildRadarSnapshotDoc(
      {
        host: 'https://tilecache.rainviewer.com',
        generated: 1700000000,
        frames: [{ time: 1700000000, path: '/v2/radar/1700000000' }],
      },
      'admin_uid_123',
      1700000000000
    );
    assert.ok(built);
    assert.equal(built.updatedBy, 'admin_uid_123');
    assert.equal(built.snapshotType, 'radar');
  });

  it('filtra únicamente productos GOES-19 permitidos en realEarthSnapshots', () => {
    const doc = buildRealEarthSnapshotDoc(
      {
        'NOAA-ERR': ['20261221_120000'],
        'G19-ABI-FD-BAND13': ['20261221_120000'],
        injectedKey: ['bad'],
      },
      'admin_uid_123',
      1700000000000
    );
    assert.ok(doc);
    assert.deepEqual(Object.keys(doc.products).sort(), ['G19-ABI-FD-BAND13', 'NOAA-ERR']);

    const parsed = sanitizeRealEarthSnapshotPayload({
      snapshotType: 'realearth',
      products: { 'NOAA-ERR': ['20261221_120000'], evil: ['x'] },
    });
    assert.ok(parsed);
    assert.deepEqual(Object.keys(parsed), ['NOAA-ERR']);
  });

  it('evalúa correctamente la frescura de snapshots compartidos', () => {
    const now = 1_700_000_000_000;
    assert.equal(isFreshSnapshot(now - 5 * 60_000, 15 * 60_000, now), true);
    assert.equal(isFreshSnapshot(now - 20 * 60_000, 15 * 60_000, now), false);
    assert.equal(isFreshSnapshot(now + 20 * 60_000, 15 * 60_000, now), false);
    assert.equal(isFreshSnapshot(0, 15 * 60_000, now), false);
  });

  it('sanea preferencias, historial y suscripciones Web Push según límites del blueprint', () => {
    const prefsDoc = buildPreferencesDoc(
      {
        ...DEFAULT_PREFERENCES,
        windGustThresholdKmh: 999,
        sirenVolume: 5,
        monitoredDepartmentIds: ['asuncion', 'bad id!', 'central', 'asuncion'],
      },
      'user_123'
    );
    assert.equal(prefsDoc.ownerId, 'user_123');
    assert.equal(prefsDoc.windGustThresholdKmh, 120);
    assert.equal(prefsDoc.sirenVolume, 1);
    assert.deepEqual(prefsDoc.monitoredDepartmentIds, ['asuncion', 'central']);

    const alertDoc = buildAlertHistoryDoc(
      {
        id: 'alert/1',
        timestamp: '12:00:00',
        departmentId: 'bad id!',
        departmentName: 'A'.repeat(200),
        severity: 'peligro',
        title: 'T'.repeat(300),
        body: 'B'.repeat(1000),
        hazards: Array.from({ length: 20 }, (_, i) => `Riesgo ${i}`),
        pushDispatched: true,
        sirenTriggered: false,
      },
      'user_123'
    );
    assert.equal(alertDoc.departmentId, 'all');
    assert.equal(alertDoc.departmentName.length, 80);
    assert.equal(alertDoc.title.length, 160);
    assert.equal(alertDoc.body.length, 800);
    assert.equal(alertDoc.hazards.length, 12);

    const badSub = buildPushSubscriptionDoc(
      {
        endpoint: 'http://insecure.example/push',
        p256dh: 'a'.repeat(32),
        auth: 'b'.repeat(16),
        monitoredDepartmentIds: ['asuncion'],
        deviceLabel: 'Android PWA',
        active: true,
      },
      'user_123'
    );
    assert.equal(badSub, null);

    const goodEndpoint = 'https://fcm.googleapis.com/fcm/send/example-token-123';
    const goodSub = buildPushSubscriptionDoc(
      {
        endpoint: goodEndpoint,
        p256dh: 'a'.repeat(32),
        auth: 'b'.repeat(16),
        monitoredDepartmentIds: ['asuncion', 'central'],
        deviceLabel: 'Android PWA',
        active: true,
      },
      'user_123'
    );
    assert.ok(goodSub);
    const id1 = derivePushSubscriptionId(goodEndpoint);
    const id2 = derivePushSubscriptionId(goodEndpoint);
    assert.equal(id1, id2);
    assert.match(id1, /^[a-zA-Z0-9_-]{1,128}$/);
  });

  it('firestore.rules mantiene default-deny, email_verified y CSP habilita Firebase', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.ok(rules.includes('allow read, write: if false;'));
    assert.ok(rules.includes('request.auth.token.email_verified == true'));
    assert.ok(rules.includes('allow update: if false;'));
    assert.ok(rules.includes('match /users/{userId}/pushSubscriptions/{subId}'));

    const vercel = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf8')) as {
      headers: Array<{ headers: Array<{ key: string; value: string }> }>;
    };
    const csp = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
    assert.ok(csp.includes('https://firestore.googleapis.com'));
    assert.ok(csp.includes('https://identitytoolkit.googleapis.com'));
    assert.ok(csp.includes('https://accounts.google.com'));
  });
});
