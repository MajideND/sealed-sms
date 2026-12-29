// Build replaces these placeholders with the complete, versioned app shell.
const VERSION = '__SEALED_VERSION__';
const FILES = __SEALED_FILES__;
const PREFIX = `sealed-shell:${self.registration.scope}:`;
const CACHE = `${PREFIX}${VERSION}`;
const absolute = (path) => new URL(path, self.registration.scope).href;
const allowed = new Set(FILES.map(absolute));
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        await cache.addAll(FILES.map((path) => new Request(absolute(path), { cache: 'reload' })));
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
    })(),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const root = new URL(self.registration.scope);
  if (url.origin !== root.origin) return;
  const navigation =
    event.request.mode === 'navigate' &&
    (url.pathname === root.pathname || url.pathname === `${root.pathname}index.html`);
  if (!navigation && !allowed.has(url.href)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(navigation ? absolute('index.html') : event.request);
      return cached || fetch(event.request);
    })(),
  );
});
