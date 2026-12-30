// Build replaces these placeholders with the complete, versioned app shell.
const VERSION = '__SEALED_VERSION__';
const RELEASE = '__SEALED_RELEASE__';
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
        const index = await cache.match(absolute('index.html'));
        if (!(await index.text()).includes(`name="sealed-build" content="${VERSION}"`)) {
          throw new Error('The published app is still updating.');
        }
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
    })(),
  );
});
self.addEventListener('message', (event) => {
  if (!event.source?.url?.startsWith(self.registration.scope)) return;
  if (event.data === 'sealed-version') {
    event.source.postMessage({ type: 'sealed-version', version: RELEASE, build: VERSION });
  } else if (event.data === 'sealed-activate') {
    event.waitUntil(self.skipWaiting());
  }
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
