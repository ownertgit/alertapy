const CACHE_NAME = 'alertapy-__BUILD_HASH__';
const CORE_ASSETS = [
  '/offline.html',
  '/manifest.json',
  '/icon.svg',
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

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Never intercept or cache Vite dev/source modules so edits always load fresh
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/src/') ||
      url.pathname.startsWith('/@') ||
      url.pathname.startsWith('/node_modules/') ||
      url.searchParams.has('t') ||
      url.searchParams.has('v'))
  ) {
    return;
  }

  // Network-first for live weather & air-quality APIs with offline cache fallback
  if (url.hostname.includes('open-meteo.com')) {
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

  // Network-first for navigation with cached page or offline fallback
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

  // Network-first for HTML & compiled /assets/*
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

  // Static PWA icons & manifest: stale-while-revalidate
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

/*
 * Sin backend ni servidor VAPID: AlertaPy opera en modo solo cliente.
 * Los avisos del sistema se emiten directamente desde la app abierta mediante
 * ServiceWorkerRegistration.showNotification() / Notification API, por lo que
 * no se registra un listener `push` remoto sin servidor.
 */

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
