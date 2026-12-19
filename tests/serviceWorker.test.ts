import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

interface MockCacheStore {
  entries: Map<string, Response>;
}

function createSwHarness(options: {
  fetchImpl: (req: Request) => Promise<Response>;
  clients?: Array<{ id: string; visibilityState: string; focused: boolean; messages: unknown[] }>;
  seedCaches?: Record<string, Record<string, Response>>;
}) {
  const stores = new Map<string, MockCacheStore>();
  const waitUntilPromises: Promise<unknown>[] = [];
  const listeners = new Map<string, (event: unknown) => void>();

  const ensureStore = (name: string): MockCacheStore => {
    let s = stores.get(name);
    if (!s) {
      s = { entries: new Map() };
      stores.set(name, s);
    }
    return s;
  };

  if (options.seedCaches) {
    for (const [cacheName, entries] of Object.entries(options.seedCaches)) {
      const store = ensureStore(cacheName);
      for (const [url, res] of Object.entries(entries)) {
        store.entries.set(url, res);
      }
    }
  }

  const keyOf = (req: Request | string): string => (typeof req === 'string' ? req : req.url);

  const matchInStore = (store: MockCacheStore, req: Request | string, opts?: { ignoreSearch?: boolean }) => {
    const raw = keyOf(req);
    const exact = store.entries.get(raw);
    if (exact) return exact.clone();
    if (opts?.ignoreSearch) {
      const targetUrl = new URL(raw, 'https://alertapy.app');
      targetUrl.search = '';
      for (const [k, v] of store.entries.entries()) {
        const candidateUrl = new URL(k, 'https://alertapy.app');
        candidateUrl.search = '';
        if (candidateUrl.href === targetUrl.href) {
          return v.clone();
        }
      }
    }
    return undefined;
  };

  const cachesApi = {
    open: async (name: string) => {
      const store = ensureStore(name);
      return {
        put: async (req: Request | string, res: Response) => {
          const url = new URL(keyOf(req), 'https://alertapy.app').href;
          store.entries.set(url, res.clone());
        },
        match: async (req: Request | string, opts?: { ignoreSearch?: boolean }) =>
          matchInStore(store, new URL(keyOf(req), 'https://alertapy.app').href, opts),
        keys: async () => Array.from(store.entries.keys()).map((u) => new Request(u)),
        delete: async (req: Request | string) =>
          store.entries.delete(new URL(keyOf(req), 'https://alertapy.app').href),
        addAll: async () => {},
      };
    },
    match: async (req: Request | string, opts?: { ignoreSearch?: boolean }) => {
      const normalized = new URL(keyOf(req), 'https://alertapy.app').href;
      for (const store of stores.values()) {
        const found = matchInStore(store, normalized, opts);
        if (found) return found;
      }
      return undefined;
    },
    keys: async () => Array.from(stores.keys()),
    delete: async (name: string) => stores.delete(name),
  };

  const clientList = options.clients ?? [];
  const openedWindows: string[] = [];

  const selfObj = {
    location: { origin: 'https://alertapy.app' },
    skipWaiting: () => {},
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
    caches: cachesApi,
    fetch: (req: Request | string) =>
      options.fetchImpl(typeof req === 'string' ? new Request(req) : req),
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
    stores,
    openedWindows,
    waitUntilPromises,
    async dispatchFetch(request: Request): Promise<{ intercepted: boolean; response?: Response }> {
      const handler = listeners.get('fetch');
      assert.ok(handler, 'fetch listener must be registered');
      let responsePromise: Promise<Response> | null = null;
      const event = {
        request,
        respondWith: (p: Promise<Response> | Response) => {
          responsePromise = Promise.resolve(p);
        },
        waitUntil: (p: Promise<unknown>) => {
          waitUntilPromises.push(Promise.resolve(p));
        },
      };
      handler(event);
      if (!responsePromise) return { intercepted: false };
      const response = await responsePromise;
      return { intercepted: true, response };
    },
    async dispatchActivate() {
      const handler = listeners.get('activate');
      assert.ok(handler);
      const localPromises: Promise<unknown>[] = [];
      handler({
        waitUntil: (p: Promise<unknown>) => localPromises.push(Promise.resolve(p)),
      });
      await Promise.all(localPromises);
    },
    async dispatchNotificationClick(departmentId: string) {
      const handler = listeners.get('notificationclick');
      assert.ok(handler);
      const localPromises: Promise<unknown>[] = [];
      handler({
        notification: { close: () => {}, data: { departmentId } },
        waitUntil: (p: Promise<unknown>) => localPromises.push(Promise.resolve(p)),
      });
      await Promise.all(localPromises);
    },
  };
}

describe('P1-5: Service Worker real (public/sw.js)', () => {
  it('separa caché de datos JSON (alertapy-data-v1) de tiles (alertapy-tiles-v1) y borra cachés legadas', async () => {
    const harness = createSwHarness({
      seedCaches: {
        'alertapy-runtime-data-v1': {
          'https://api.open-meteo.com/v1/old': new Response('{}', { status: 200 }),
        },
      },
      fetchImpl: async (req) => new Response(req.url.includes('open-meteo') ? '{}' : 'png', { status: 200 }),
    });

    await harness.dispatchActivate();
    assert.equal(harness.stores.has('alertapy-runtime-data-v1'), false, 'Debe eliminar caché legada');

    await harness.dispatchFetch(new Request('https://api.open-meteo.com/v1/forecast?lat=-25'));
    await harness.dispatchFetch(new Request('https://tilecache.rainviewer.com/v2/radar/1/256/6/1/2/2/1_1.png'));
    await Promise.all(harness.waitUntilPromises);

    assert.ok(harness.stores.has('alertapy-data-v1'), 'Open-Meteo debe ir en alertapy-data-v1');
    assert.ok(harness.stores.has('alertapy-tiles-v1'), 'Los tiles deben ir en alertapy-tiles-v1');
    assert.equal(harness.stores.get('alertapy-data-v1')?.entries.size, 1);
    assert.equal(harness.stores.get('alertapy-tiles-v1')?.entries.size, 1);
  });

  it('lee x-alertapy-cached-at y x-alertapy-ttl-ms y marca x-alertapy-expired cuando vence', async () => {
    const url = 'https://api.open-meteo.com/v1/forecast?lat=-25';
    const expiredTs = Date.now() - 25 * 60 * 1000; // 25 min > 15 min TTL
    const harness = createSwHarness({
      seedCaches: {
        'alertapy-data-v1': {
          [url]: new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: {
              'x-alertapy-cached-at': String(expiredTs),
              'x-alertapy-ttl-ms': String(15 * 60 * 1000),
            },
          }),
        },
      },
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });

    const res = await harness.dispatchFetch(new Request(url));
    assert.equal(res.intercepted, true);
    assert.equal(res.response?.headers.get('x-alertapy-stale'), 'true');
    assert.equal(res.response?.headers.get('x-alertapy-expired'), 'true');
  });

  it('hace fallback a caché cuando Open-Meteo responde HTTP 500 o 429', async () => {
    const url = 'https://api.open-meteo.com/v1/forecast?lat=-25';
    const freshTs = Date.now() - 2 * 60 * 1000;
    const seed = {
      'alertapy-data-v1': {
        [url]: new Response(JSON.stringify({ cached: true }), {
          status: 200,
          headers: {
            'x-alertapy-cached-at': String(freshTs),
            'x-alertapy-ttl-ms': String(15 * 60 * 1000),
          },
        }),
      },
    };

    for (const status of [500, 429]) {
      const harness = createSwHarness({
        seedCaches: seed,
        fetchImpl: async () => new Response('fail', { status }),
      });
      const res = await harness.dispatchFetch(new Request(url));
      assert.equal(res.intercepted, true);
      assert.equal(res.response?.status, 200, `Debe usar fallback de caché ante HTTP ${status}`);
      assert.equal(res.response?.headers.get('x-alertapy-stale'), 'true');
      assert.equal(res.response?.headers.get('x-alertapy-expired'), 'false');
    }
  });

  it('no intercepta cartocdn.com (fuera del CSP)', async () => {
    const harness = createSwHarness({
      fetchImpl: async () => new Response('tile', { status: 200 }),
    });
    const res = await harness.dispatchFetch(
      new Request('https://a.basemaps.cartocdn.com/dark_all/6/21/36.png')
    );
    assert.equal(res.intercepted, false);
  });

  it('envuelve la revalidación SWR de tiles en event.waitUntil', async () => {
    const tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/6/36/21';
    const harness = createSwHarness({
      seedCaches: {
        'alertapy-tiles-v1': {
          [tileUrl]: new Response('old-tile', { status: 200 }),
        },
      },
      fetchImpl: async () => new Response('new-tile', { status: 200 }),
    });

    const res = await harness.dispatchFetch(new Request(tileUrl));
    assert.equal(res.intercepted, true);
    assert.equal(await res.response?.text(), 'old-tile');
    assert.ok(harness.waitUntilPromises.length >= 1, 'Debe registrar revalidación SWR en waitUntil');
    await Promise.all(harness.waitUntilPromises);
    const updated = await harness.stores.get('alertapy-tiles-v1')?.entries.get(tileUrl)?.text();
    assert.equal(updated, 'new-tile');
  });

  it('resuelve navegación offline con query string usando ignoreSearch y fallback a /', async () => {
    const harness = createSwHarness({
      seedCaches: {
        'alertapy-__BUILD_HASH__': {
          'https://alertapy.app/': new Response('<html>SPA shell</html>', { status: 200 }),
          'https://alertapy.app/offline.html': new Response('<html>offline</html>', { status: 200 }),
        },
      },
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });

    const navReq = new Request('https://alertapy.app/?dept=asuncion');
    Object.defineProperty(navReq, 'mode', { value: 'navigate' });
    const res = await harness.dispatchFetch(navReq);
    assert.equal(res.intercepted, true);
    assert.equal(await res.response?.text(), '<html>SPA shell</html>');
  });

  it('notificationclick prefiere un cliente visible sobre clients[0] oculto', async () => {
    const hidden = { id: 'hidden', visibilityState: 'hidden', focused: false, messages: [] as unknown[] };
    const visible = { id: 'visible', visibilityState: 'visible', focused: false, messages: [] as unknown[] };
    const harness = createSwHarness({
      clients: [hidden, visible],
      fetchImpl: async () => new Response('', { status: 200 }),
    });

    await harness.dispatchNotificationClick('itapua');
    assert.equal(hidden.focused, false);
    assert.equal(hidden.messages.length, 0);
    assert.equal(visible.focused, true);
    assert.deepEqual(JSON.parse(JSON.stringify(visible.messages)), [
      { type: 'SELECT_DEPARTMENT', departmentId: 'itapua', tab: 'radar' },
    ]);
  });
});
