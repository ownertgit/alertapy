const CACHE_NAME = 'alertapy-__BUILD_HASH__';
const DATA_CACHE_NAME = 'alertapy-runtime-data-v1';

const CORE_ASSETS = [
  '/offline.html',
  '/offline.js',
  '/manifest.json',
  '/icon.svg',
  '/notification-icon.svg',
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

// Topes de cuota para almacenamiento en caché de datos y tiles (Fase 6)
const MAX_DATA_CACHE_ITEMS = 90;
const OPEN_METEO_TTL_MS = 15 * 60 * 1000; // 15 minutos de frescura
const RAINVIEWER_TTL_MS = 6 * 60 * 1000;  // 6 minutos para cuadros radar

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
  const allowedCaches = [CACHE_NAME, DATA_CACHE_NAME];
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

  // 1. Telemetría y pronóstico Open-Meteo: Network-First con fallback a caché y encabezado de frescura
  if (url.hostname.includes('open-meteo.com')) {
    event.respondWith(
      fetch(event.request)
        .then(async (res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            const cache = await caches.open(DATA_CACHE_NAME);
            const headers = new Headers(clone.headers);
            headers.set('x-alertapy-cached-at', String(Date.now()));
            headers.set('x-alertapy-ttl-ms', String(OPEN_METEO_TTL_MS));
            const blob = await clone.blob();
            await cache.put(event.request, new Response(blob, { status: clone.status, headers }));
            void trimCache(DATA_CACHE_NAME, MAX_DATA_CACHE_ITEMS);
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) {
            const staleHeaders = new Headers(cached.headers);
            staleHeaders.set('x-alertapy-stale', 'true');
            const blob = await cached.blob();
            return new Response(blob, {
              status: cached.status,
              statusText: cached.statusText,
              headers: staleHeaders,
            });
          }
          return Response.error();
        })
    );
    return;
  }

  // 2. Metadatos de RainViewer: Network-First con caché controlada
  if (url.hostname.includes('rainviewer.com') && url.pathname.includes('weather-maps.json')) {
    event.respondWith(
      fetch(event.request)
        .then(async (res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            const cache = await caches.open(DATA_CACHE_NAME);
            const headers = new Headers(clone.headers);
            headers.set('x-alertapy-cached-at', String(Date.now()));
            headers.set('x-alertapy-ttl-ms', String(RAINVIEWER_TTL_MS));
            const blob = await clone.blob();
            await cache.put(event.request, new Response(blob, { status: clone.status, headers }));
            void trimCache(DATA_CACHE_NAME, MAX_DATA_CACHE_ITEMS);
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) {
            const staleHeaders = new Headers(cached.headers);
            staleHeaders.set('x-alertapy-stale', 'true');
            const blob = await cached.blob();
            return new Response(blob, {
              status: cached.status,
              statusText: cached.statusText,
              headers: staleHeaders,
            });
          }
          return Response.error();
        })
    );
    return;
  }

  // 3. Tiles de mapa base y satélite/radar: Stale-While-Revalidate con límite de cuota
  if (
    url.hostname.includes('tilecache.rainviewer.com') ||
    url.hostname.includes('realearth.ssec.wisc.edu') ||
    url.hostname.includes('server.arcgisonline.com') ||
    url.hostname.includes('cartocdn.com')
  ) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const fetchPromise = fetch(event.request)
          .then(async (res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              const cache = await caches.open(DATA_CACHE_NAME);
              await cache.put(event.request, clone);
              void trimCache(DATA_CACHE_NAME, MAX_DATA_CACHE_ITEMS);
            }
            return res;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // 4. Navegación SPA con fallback a offline.html
  if (url.origin === self.location.origin && event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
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
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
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
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return res;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const deptId =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.departmentId === 'string'
      ? event.notification.data.departmentId
      : '';
  const targetUrl = deptId ? `/?dept=${encodeURIComponent(deptId)}` : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      if (clients.length > 0) {
        const client = clients[0];
        if ('focus' in client) {
          await client.focus();
        }
        if (deptId && typeof client.postMessage === 'function') {
          client.postMessage({ type: 'SELECT_DEPARTMENT', departmentId: deptId });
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
