const CACHE_NAME = 'alertapy-__BUILD_HASH__';
const DATA_CACHE_NAME = 'alertapy-data-v1';
const TILES_CACHE_NAME = 'alertapy-tiles-v1';
const NOTIFICATION_BADGE_URL = '/notification-badge-96x96.png';
const NOTIFICATION_ICON_URL = '/pwa-192x192.png';

const CORE_ASSETS = [
  '/',
  '/offline.html',
  '/offline.js',
  '/manifest.json',
  '/icon.svg',
  '/notification-icon.svg',
  NOTIFICATION_BADGE_URL,
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/fonts/fonts.css',
  '/fonts/dm-sans-italic-latin-ext-1.woff2',
  '/fonts/dm-sans-italic-latin-2.woff2',
  '/fonts/dm-sans-normal-latin-ext-3.woff2',
  '/fonts/dm-sans-normal-latin-4.woff2',
  '/fonts/jetbrains-mono-normal-latin-ext-5.woff2',
  '/fonts/jetbrains-mono-normal-latin-6.woff2',
  '/fonts/plus-jakarta-sans-normal-latin-ext-7.woff2',
  '/fonts/plus-jakarta-sans-normal-latin-8.woff2',
];

// Topes separados: JSON de datos vs tiles gráficos para evitar expulsar telemetría (P1-5)
const MAX_DATA_CACHE_ITEMS = 20;
const MAX_TILES_CACHE_ITEMS = 120;
const OPEN_METEO_TTL_MS = 15 * 60 * 1000; // 15 minutos de frescura
const RAINVIEWER_TTL_MS = 6 * 60 * 1000;  // 6 minutos para cuadros radar

function isHostOrSubdomain(hostname, domain) {
  const normalized = String(hostname || '').toLowerCase();
  return normalized === domain || normalized.endsWith(`.${domain}`);
}

/**
 * Poda FIFO de la caché para respetar el tope de almacenamiento y evitar consumo excesivo en móviles.
 */
async function trimCache(cacheName, maxItems) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxItems) {
      const itemsToDelete = keys.slice(0, keys.length - maxItems);
      await Promise.all(itemsToDelete.map((req) => cache.delete(req)));
    }
  } catch {
    // Errores de caché no bloquean la aplicación
  }
}

/**
 * Evalúa TTL real almacenado en cabeceras y marca obsolescencia/vencimiento.
 */
async function buildStaleDataResponse(cached, defaultTtlMs, upstreamStatus) {
  const cachedAtRaw = Number(cached.headers.get('x-alertapy-cached-at'));
  const ttlRaw = Number(cached.headers.get('x-alertapy-ttl-ms'));
  const ttlMs = Number.isFinite(ttlRaw) && ttlRaw > 0 ? ttlRaw : defaultTtlMs;
  const ageMs = Number.isFinite(cachedAtRaw) && cachedAtRaw > 0 ? Date.now() - cachedAtRaw : Infinity;
  const isExpired = ageMs > ttlMs;

  const staleHeaders = new Headers(cached.headers);
  staleHeaders.set('x-alertapy-stale', 'true');
  staleHeaders.set('x-alertapy-expired', isExpired ? 'true' : 'false');
  if (typeof upstreamStatus === 'number') {
    staleHeaders.set('x-alertapy-upstream-status', String(upstreamStatus));
  }

  const blob = await cached.blob();
  return new Response(blob, {
    status: cached.status,
    statusText: cached.statusText,
    headers: staleHeaders,
  });
}

async function handleNetworkFirstData(request, ttlMs) {
  const dataCache = await caches.open(DATA_CACHE_NAME);
  try {
    const res = await fetch(request);
    if (res && res.status === 200) {
      const clone = res.clone();
      const headers = new Headers(clone.headers);
      headers.set('x-alertapy-cached-at', String(Date.now()));
      headers.set('x-alertapy-ttl-ms', String(ttlMs));
      const blob = await clone.blob();
      await dataCache.put(request, new Response(blob, { status: clone.status, headers }));
      await trimCache(DATA_CACHE_NAME, MAX_DATA_CACHE_ITEMS);
      return res;
    }

    if (res && (res.status === 429 || res.status >= 500)) {
      const cached = await dataCache.match(request);
      if (cached) {
        return buildStaleDataResponse(cached, ttlMs, res.status);
      }
    }
    return res;
  } catch {
    const cached = await dataCache.match(request);
    if (cached) {
      return buildStaleDataResponse(cached, ttlMs);
    }
    return Response.error();
  }
}

function parsePushPayload(event) {
  const fallback = {
    title: 'AlertaPy · Aviso Meteorológico',
    body: 'Se detectó una condición de tiempo severo. Abre la aplicación para ver los detalles.',
    tag: 'alertapy-push',
    departmentId: '',
    severity: 'peligro',
    url: '/',
  };

  if (!event || !event.data) return fallback;

  try {
    const parsed = event.data.json();
    if (!parsed || typeof parsed !== 'object') return fallback;
    const severity =
      parsed.severity === 'extremo' ||
      parsed.severity === 'peligro' ||
      parsed.severity === 'precaucion' ||
      parsed.severity === 'normal'
        ? parsed.severity
        : 'peligro';
    const departmentId = typeof parsed.departmentId === 'string' ? parsed.departmentId : '';
    const title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : fallback.title;
    const body = typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim() : fallback.body;
    const tag =
      typeof parsed.tag === 'string' && parsed.tag.trim()
        ? parsed.tag.trim()
        : departmentId
        ? `alertapy-${departmentId}`
        : 'alertapy-push';
    const safeUrl =
      typeof parsed.url === 'string' && parsed.url.startsWith('/') && !parsed.url.startsWith('//')
        ? parsed.url
        : departmentId
        ? `/?tab=radar&dept=${encodeURIComponent(departmentId)}`
        : '/';

    return { title, body, tag, departmentId, severity, url: safeUrl };
  } catch {
    try {
      const text = event.data.text();
      if (typeof text === 'string' && text.trim()) {
        return { ...fallback, body: text.trim().slice(0, 280) };
      }
    } catch {
      // Ignorar fallo de lectura de payload push
    }
    return fallback;
  }
}

function buildPushNotificationOptions(payload) {
  const isCritical = payload.severity === 'extremo';
  const isHigh = isCritical || payload.severity === 'peligro';
  const vibrate = isCritical
    ? [400, 150, 400, 150, 700, 150, 400]
    : payload.severity === 'peligro'
    ? [300, 120, 300]
    : [180];

  return {
    body: payload.body,
    icon: NOTIFICATION_ICON_URL,
    badge: NOTIFICATION_BADGE_URL,
    tag: payload.tag,
    renotify: true,
    requireInteraction: isHigh,
    vibrate,
    timestamp: Date.now(),
    data: {
      departmentId: payload.departmentId,
      severity: payload.severity,
      url: payload.url,
    },
    actions: [
      { action: 'open-radar', title: 'Ver Radar' },
      { action: 'open-protocols', title: 'Protocolos' },
    ],
  };
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const allowedCaches = [CACHE_NAME, DATA_CACHE_NAME, TILES_CACHE_NAME];
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !allowedCaches.includes(k)).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Nunca interceptar ni cachear módulos Vite en desarrollo
  if (
    event.request.mode !== 'navigate' &&
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/src/') ||
      url.pathname.startsWith('/@') ||
      url.pathname.startsWith('/node_modules/') ||
      url.searchParams.has('t') ||
      url.searchParams.has('v'))
  ) {
    return;
  }

  // 1. Telemetría y pronóstico Open-Meteo: Network-First con fallback a caché en fallo de red, 429 o 5xx
  if (isHostOrSubdomain(url.hostname, 'open-meteo.com')) {
    event.respondWith(handleNetworkFirstData(event.request, OPEN_METEO_TTL_MS));
    return;
  }

  // 2. Metadatos de RainViewer: Network-First con caché separada y TTL real
  if (isHostOrSubdomain(url.hostname, 'rainviewer.com') && url.pathname.includes('weather-maps.json')) {
    event.respondWith(handleNetworkFirstData(event.request, RAINVIEWER_TTL_MS));
    return;
  }

  // 3. Tiles de mapa base y satélite/radar (solo hosts permitidos por CSP, coincidencia exacta)
  if (
    url.hostname === 'tilecache.rainviewer.com' ||
    url.hostname === 'realearth.ssec.wisc.edu' ||
    url.hostname === 'server.arcgisonline.com'
  ) {
    event.respondWith(
      caches.open(TILES_CACHE_NAME).then(async (tileCache) => {
        const cached = await tileCache.match(event.request);
        const fetchPromise = fetch(event.request)
          .then(async (res) => {
            if (res && res.status === 200) {
              await tileCache.put(event.request, res.clone());
              await trimCache(TILES_CACHE_NAME, MAX_TILES_CACHE_ITEMS);
            }
            return res;
          })
          .catch(() => cached || Response.error());

        if (cached) {
          event.waitUntil(fetchPromise);
          return cached;
        }
        return fetchPromise;
      })
    );
    return;
  }

  // 4. Navegación SPA con fallback ignoreSearch -> / -> /offline.html
  if (url.origin === self.location.origin && event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(event.request, clone))
                .catch(() => {})
            );
          }
          return res;
        })
        .catch(async () => {
          const exact = await caches.match(event.request);
          if (exact) return exact;
          const noSearch = await caches.match(event.request, { ignoreSearch: true });
          if (noSearch) return noSearch;
          const root = await caches.match('/');
          if (root) return root;
          const offlineFallback = await caches.match('/offline.html');
          return offlineFallback || Response.error();
        })
    );
    return;
  }

  // 5. Assets estáticos compilados (/assets/* y entry HTML)
  if (
    url.origin === self.location.origin &&
    (url.pathname === '/' ||
      url.pathname.endsWith('.html') ||
      url.pathname.startsWith('/assets/'))
  ) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(event.request, clone))
                .catch(() => {})
            );
          }
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // 6. Iconos PWA y fuentes locales: Stale-While-Revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const fetchPromise = fetch(event.request)
          .then((res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              return caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(event.request, clone))
                .then(() => res);
            }
            return res;
          })
          .catch(() => cached || Response.error());

        if (cached) {
          event.waitUntil(fetchPromise);
          return cached;
        }
        return fetchPromise;
      })
    );
  }
});

// Web Push real (cuando el despliegue configura servidor VAPID).
// Nota: los navegadores no permiten sintetizar sirenas continuas en el Service Worker;
// el sistema reproduce el tono de notificación y la vibración configurada.
self.addEventListener('push', (event) => {
  if (!self.registration || typeof self.registration.showNotification !== 'function') return;
  const payload = parsePushPayload(event);
  event.waitUntil(
    self.registration.showNotification(payload.title, buildPushNotificationOptions(payload))
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client && typeof client.postMessage === 'function') {
          client.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGED' });
        }
      }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data =
    event.notification && event.notification.data && typeof event.notification.data === 'object'
      ? event.notification.data
      : {};
  const deptId = typeof data.departmentId === 'string' ? data.departmentId : '';
  const targetTab = event.action === 'open-protocols' ? 'protocolos' : 'radar';
  const params = new URLSearchParams();
  params.set('tab', targetTab);
  if (deptId) params.set('dept', deptId);
  const targetUrl = `/?${params.toString()}`;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      if (clients.length > 0) {
        const client =
          clients.find((c) => c && c.visibilityState === 'visible') || clients[0];
        if ('focus' in client) {
          await client.focus();
        }
        if (typeof client.postMessage === 'function') {
          client.postMessage({
            type: 'SELECT_DEPARTMENT',
            departmentId: deptId,
            tab: targetTab,
          });
        }
        return client;
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
