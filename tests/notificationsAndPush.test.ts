import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  buildNotificationOptions,
  NOTIFICATION_BADGE_URL,
  type AlertLogItem,
} from '../src/services/pushService';
import { processAlertEngineCycle } from '../src/services/alertEngineCoordinator';
import {
  getConfiguredPushApiBase,
  getConfiguredVapidPublicKey,
  urlBase64ToUint8Array,
} from '../src/services/webPushConfig';
import { PARAGUAY_DEPARTMENTS } from '../src/data/paraguayRegions';
import { DEFAULT_PREFERENCES } from '../src/services/weatherUtils';
import { evaluateDepartmentHazards } from '../src/services/hazardEvaluator';

function createSwPushHarness(options?: {
  clients?: Array<{ id: string; visibilityState: string; focused: boolean; messages: unknown[] }>;
}) {
  const listeners = new Map<string, (event: unknown) => void>();
  const shownNotifications: Array<{ title: string; options: Record<string, unknown> }> = [];
  const openedWindows: string[] = [];
  const clientList = options?.clients ?? [];

  const selfObj = {
    location: { origin: 'https://alertapy.app' },
    skipWaiting: () => {},
    registration: {
      showNotification: async (title: string, opts: Record<string, unknown>) => {
        shownNotifications.push({ title, options: opts });
      },
    },
    clients: {
      claim: async () => {},
      matchAll: async () =>
        clientList.map((c) => ({
          id: c.id,
          visibilityState: c.visibilityState,
          focus: async () => {
            c.focused = true;
          },
          postMessage: (msg: unknown) => {
            c.messages.push(msg);
          },
        })),
      openWindow: async (url: string) => {
        openedWindows.push(url);
      },
    },
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners.set(type, handler);
    },
  };

  const swPath = path.resolve(process.cwd(), 'public/sw.js');
  const code = fs.readFileSync(swPath, 'utf8');
  const context = vm.createContext({
    self: selfObj,
    caches: {
      open: async () => ({
        put: async () => {},
        match: async () => undefined,
        keys: async () => [],
        delete: async () => false,
        addAll: async () => {},
      }),
      match: async () => undefined,
      keys: async () => [],
      delete: async () => false,
    },
    fetch: async () => new Response('', { status: 200 }),
    Request,
    Response,
    Headers,
    URL,
    URLSearchParams,
    Date,
    Promise,
    Array,
    Number,
    String,
    Math,
    Object,
    console,
  });

  vm.runInContext(code, context, { filename: 'public/sw.js' });

  return {
    shownNotifications,
    openedWindows,
    async dispatchPush(data?: { json?: () => unknown; text?: () => string }) {
      const handler = listeners.get('push');
      assert.ok(handler, 'push listener must be registered');
      const localPromises: Promise<unknown>[] = [];
      handler({
        data,
        waitUntil: (p: Promise<unknown>) => localPromises.push(Promise.resolve(p)),
      });
      await Promise.all(localPromises);
    },
    async dispatchPushSubscriptionChange() {
      const handler = listeners.get('pushsubscriptionchange');
      assert.ok(handler, 'pushsubscriptionchange listener must be registered');
      const localPromises: Promise<unknown>[] = [];
      handler({
        waitUntil: (p: Promise<unknown>) => localPromises.push(Promise.resolve(p)),
      });
      await Promise.all(localPromises);
    },
    async dispatchNotificationClick(opts: { departmentId?: string; action?: string }) {
      const handler = listeners.get('notificationclick');
      assert.ok(handler, 'notificationclick listener must be registered');
      const localPromises: Promise<unknown>[] = [];
      handler({
        action: opts.action ?? '',
        notification: { close: () => {}, data: { departmentId: opts.departmentId ?? '' } },
        waitUntil: (p: Promise<unknown>) => localPromises.push(Promise.resolve(p)),
      });
      await Promise.all(localPromises);
    },
    dispatchFetch(request: Request): boolean {
      const handler = listeners.get('fetch');
      assert.ok(handler, 'fetch listener must be registered');
      let intercepted = false;
      handler({
        request,
        respondWith: () => {
          intercepted = true;
        },
        waitUntil: () => {},
      });
      return intercepted;
    },
  };
}

describe('Notificaciones PWA, badge Android, sirena verídica y Web Push', () => {
  it('verifica que el badge de Android existe como PNG real 96x96 RGBA', () => {
    const badgePath = path.resolve(process.cwd(), 'public', 'notification-badge-96x96.png');
    assert.ok(fs.existsSync(badgePath), 'Debe existir public/notification-badge-96x96.png');
    const buf = fs.readFileSync(badgePath);
    assert.equal(buf[0], 137);
    assert.equal(buf[1], 80); // P
    assert.equal(buf[2], 78); // N
    assert.equal(buf[3], 71); // G
    assert.equal(buf.readUInt32BE(16), 96, 'Ancho debe ser 96 px');
    assert.equal(buf.readUInt32BE(20), 96, 'Alto debe ser 96 px');
    assert.equal(buf[25], 6, 'Color type debe ser RGBA (6) para transparencia real');
  });

  it('buildNotificationOptions usa badge PNG 96x96, renotify, vibración escalada y omite actions fuera del SW', () => {
    const swOpts = buildNotificationOptions({
      body: 'Tormenta extrema en curso',
      tag: 'alertapy-asuncion',
      departmentId: 'asuncion',
      severity: 'extremo',
      forServiceWorker: true,
      now: 1700000000000,
    });
    assert.equal(swOpts.badge, NOTIFICATION_BADGE_URL);
    assert.equal(swOpts.renotify, true);
    assert.equal(swOpts.requireInteraction, true);
    assert.deepEqual(swOpts.vibrate, [400, 150, 400, 150, 700, 150, 400]);
    assert.equal(swOpts.actions?.length, 2);

    const pageOpts = buildNotificationOptions({
      body: 'Aviso preventivo',
      tag: 'alertapy-central',
      departmentId: 'central',
      severity: 'precaucion',
      forServiceWorker: false,
      now: 1700000000000,
    });
    assert.equal(pageOpts.actions, undefined, 'In-page Notification API no debe recibir actions');
    assert.equal(pageOpts.requireInteraction, false);
    assert.deepEqual(pageOpts.vibrate, [180]);
  });

  it('processAlertEngineCycle registra sirenTriggered=false cuando el navegador bloquea la sirena', async () => {
    const now = Date.UTC(2026, 11, 14, 19, 0, 0);
    const dept = PARAGUAY_DEPARTMENTS[0];
    const prefs = {
      ...DEFAULT_PREFERENCES,
      monitoredDepartmentIds: [dept.id],
      pushEnabled: true,
      sirenEnabled: true,
      autoSirenOnExtreme: true,
    };

    const severeDept = evaluateDepartmentHazards(
      {
        department: dept,
        timestamp: '2026-12-14T15:55',
        dataTimestampMs: now - 5 * 60 * 1000,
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
        isServedFromStaleCache: false,
      },
      prefs
    );

    const logs: AlertLogItem[] = [];
    const seenSeverities: Array<string | undefined> = [];

    await processAlertEngineCycle(
      {
        departments: [severeDept],
        prefs,
        isSimMode: false,
        tracks: {},
        pushPermission: 'granted',
        now,
        lastManualSirenAt: 0,
      },
      {
        sendPush: async (_t, _b, _tag, _deptId, sev) => {
          seenSeverities.push(sev);
          return true;
        },
        startSiren: async () => false, // simulando bloqueo de autoplay
        onToast: () => {},
        onAppendLog: (item) => logs.push(item),
        saveTracks: () => {},
      }
    );

    assert.equal(logs.length, 1);
    assert.equal(logs[0].sirenTriggered, false, 'No debe registrar sirena activada si autoplay la bloqueó');
    assert.equal(logs[0].pushDispatched, true);
    assert.equal(seenSeverities[0], 'extremo');
  });

  it('sw.js procesa eventos push válidos, malformados y rechaza URLs inseguras', async () => {
    const harness = createSwPushHarness();

    await harness.dispatchPush({
      json: () => ({
        title: 'EMERGENCIA CRÍTICA · Asunción',
        body: 'Ráfagas de 95 km/h',
        departmentId: 'asuncion',
        severity: 'extremo',
        url: '//evil.example/phish',
      }),
    });

    assert.equal(harness.shownNotifications.length, 1);
    const first = harness.shownNotifications[0];
    assert.equal(first.title, 'EMERGENCIA CRÍTICA · Asunción');
    assert.equal(first.options.badge, '/notification-badge-96x96.png');
    assert.equal(first.options.renotify, true);
    assert.equal(first.options.requireInteraction, true);
    assert.equal(
      (first.options.data as { url?: string }).url,
      '/?tab=radar&dept=asuncion',
      'Debe sanitizar URLs externas o protocol-relative'
    );

    // Payload vacío/malformado no debe lanzar error
    await harness.dispatchPush({
      json: () => {
        throw new Error('bad json');
      },
      text: () => 'Aviso textual de respaldo',
    });
    assert.equal(harness.shownNotifications.length, 2);
    assert.equal(harness.shownNotifications[1].options.body, 'Aviso textual de respaldo');
  });

  it('sw.js enruta acción open-protocols, avisa pushsubscriptionchange y valida hosts estrictos', async () => {
    const visible = { id: 'v1', visibilityState: 'visible', focused: false, messages: [] as unknown[] };
    const harness = createSwPushHarness({ clients: [visible] });

    await harness.dispatchNotificationClick({ departmentId: 'central', action: 'open-protocols' });
    assert.deepEqual(JSON.parse(JSON.stringify(visible.messages)), [
      { type: 'SELECT_DEPARTMENT', departmentId: 'central', tab: 'protocolos' },
    ]);

    await harness.dispatchPushSubscriptionChange();
    assert.deepEqual(JSON.parse(JSON.stringify(visible.messages[1])), {
      type: 'PUSH_SUBSCRIPTION_CHANGED',
    });

    assert.equal(
      harness.dispatchFetch(new Request('https://api.open-meteo.com.evil.example/v1/forecast')),
      false,
      'No debe interceptar dominios impostores que contengan open-meteo.com'
    );
    assert.equal(
      harness.dispatchFetch(new Request('https://api.open-meteo.com/v1/forecast')),
      true
    );

    const noClientHarness = createSwPushHarness();
    await noClientHarness.dispatchNotificationClick({ departmentId: 'alto_parana', action: 'open-protocols' });
    assert.deepEqual(noClientHarness.openedWindows, ['/?tab=protocolos&dept=alto_parana']);
  });

  it('webPushClient convierte claves Base64URL y detecta estado no configurado', () => {
    const bytes = urlBase64ToUint8Array('SGVsbG8td29ybGRf');
    assert.ok(bytes instanceof Uint8Array);
    assert.equal(Buffer.from(bytes).toString('utf8'), 'Hello-world_');

    assert.equal(getConfiguredVapidPublicKey({}), null);
    assert.equal(getConfiguredVapidPublicKey({ VITE_VAPID_PUBLIC_KEY: 'short' }), null);
    assert.equal(
      getConfiguredVapidPublicKey({ VITE_VAPID_PUBLIC_KEY: '  BEl62iUYgUivxIkv69yViEuiBIa-Ib9  ' }),
      'BEl62iUYgUivxIkv69yViEuiBIa-Ib9'
    );
    assert.equal(getConfiguredPushApiBase({}), '/api/push');
    assert.equal(getConfiguredPushApiBase({ VITE_PUSH_API_BASE: 'https://push.example.py/api///' }), 'https://push.example.py/api');
  });
});
