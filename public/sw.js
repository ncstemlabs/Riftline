/* RIFTLINE offline shell. Navigations go to the network first so deploys update
   cleanly; hashed build assets and icons are cached during install and updated
   in the background as they are fetched. */
const CACHE = 'riftline-shell-v2';
const CORE = [
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

async function precache() {
  const cache = await caches.open(CACHE);
  const shell = fetch('./', { cache: 'reload' })
    .then(async (response) => {
      if (!response.ok) return;
      const html = await response.clone().text();
      await cache.put('./', response);
      const assets = new Set();
      for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        try {
          const url = new URL(match[1], self.registration.scope);
          if (url.origin === self.location.origin && /\.(?:js|css)$/.test(url.pathname)) {
            assets.add(url.href);
          }
        } catch {
          // Ignore malformed or inline links.
        }
      }
      await Promise.allSettled([...assets].map((url) => cache.add(new Request(url, { cache: 'reload' }))));
    })
    .catch(() => undefined);
  const core = Promise.allSettled(CORE.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
  await Promise.all([shell, core]);
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('./', copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = (await caches.match('./')) || (await caches.match(request));
          return cached || new Response('RIFTLINE is offline and has no cached copy yet.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((hit) => {
      const fromNetwork = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => hit);
      return hit || fromNetwork;
    }),
  );
});
