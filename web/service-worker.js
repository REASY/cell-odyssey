// The build supplies assets and revision. Keep a running experiment on one
// version until all of its pages have closed, including the Wasm workers.
const scope = self.registration.scope;
const prefix = 'InnerCosmos:' + scope + ':';
const current = prefix + revision;
const urls = new Set(assets.map((file) => new URL(file, scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(current)
      .then((cache) =>
        cache.addAll(Array.from(urls, (url) => new Request(url, { cache: 'reload' }))),
      ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(prefix) && key !== current)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  // A fragment selects a view within the cached explorer, lab or cinema page.
  const path = request.url.split('#')[0];
  const url = path === scope ? new URL('index.html', scope).href : path;
  if (!urls.has(url)) return;
  event.respondWith(
    caches
      .open(current)
      .then((cache) => cache.match(url))
      .then((hit) => hit || fetch(request)),
  );
});
