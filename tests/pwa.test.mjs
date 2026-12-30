import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const template = await readFile(new URL('../site/sw.js', import.meta.url), 'utf8');
function worker({ failInstall = false, htmlVersion = 'test-release' } = {}) {
  const handlers = {},
    cachesByName = new Map(),
    requested = [];
  const scope = 'https://example.invalid/custom-project/';
  const prefix = `sealed-shell:${scope}:`;
  cachesByName.set(`${prefix}old`, new Map());
  cachesByName.set('another-app-cache', new Map());
  let claimed = false,
    skipped = false,
    network = 0;
  const caches = {
    async open(name) {
      if (!cachesByName.has(name)) cachesByName.set(name, new Map());
      const entries = cachesByName.get(name);
      return {
        async addAll(requests) {
          if (failInstall) throw new Error('Offline during install');
          for (const request of requests) {
            requested.push(request.url);
            entries.set(request.url, {
              body: request.url,
              text: async () => `<meta name="sealed-build" content="${htmlVersion}">`,
            });
          }
        },
        async match(request) {
          return entries.get(typeof request === 'string' ? request : request.url);
        },
      };
    },
    async keys() {
      return [...cachesByName.keys()];
    },
    async delete(name) {
      return cachesByName.delete(name);
    },
  };
  runInNewContext(
    template
      .replace('__SEALED_VERSION__', 'test-release')
      .replace(
        '__SEALED_FILES__',
        JSON.stringify(['index.html', 'assets-version/app.js', 'manifest.webmanifest']),
      ),
    {
      self: {
        registration: { scope },
        async skipWaiting() {
          skipped = true;
        },
        clients: {
          async claim() {
            claimed = true;
          },
        },
        addEventListener(name, callback) {
          handlers[name] = callback;
        },
      },
      caches,
      URL,
      Request,
      Set,
      async fetch() {
        network++;
        throw new Error('Network disabled for test');
      },
    },
  );
  return {
    handlers,
    cachesByName,
    requested,
    prefix,
    claimed: () => claimed,
    skipped: () => skipped,
    network: () => network,
  };
}
async function lifecycle(handler) {
  let job;
  handler({
    waitUntil(promise) {
      job = promise;
    },
  });
  return job;
}

test('offline worker caches a complete scoped shell, serves navigation without network, and leaves unrelated caches alone', async () => {
  const w = worker();
  await lifecycle(w.handlers.install);
  assert.equal(w.requested.length, 3);
  assert.ok(w.requested.every((url) => url.startsWith('https://example.invalid/custom-project/')));
  await lifecycle(w.handlers.activate);
  assert.ok(w.claimed());
  assert.ok(!w.cachesByName.has(`${w.prefix}old`));
  assert.ok(w.cachesByName.has('another-app-cache'));
  let response;
  w.handlers.fetch({
    request: {
      method: 'GET',
      mode: 'navigate',
      url: 'https://example.invalid/custom-project/?source=home',
    },
    respondWith(promise) {
      response = promise;
    },
  });
  assert.equal((await response).body, 'https://example.invalid/custom-project/index.html');
  assert.equal(w.network(), 0);
  for (const request of [
    { method: 'POST', url: 'https://example.invalid/custom-project/' },
    { method: 'GET', mode: 'cors', url: 'https://other.invalid/private-data' },
    { method: 'GET', mode: 'navigate', url: 'https://example.invalid/another-app/' },
    { method: 'GET', mode: 'cors', url: 'https://example.invalid/custom-project/backup.json' },
  ])
    w.handlers.fetch({
      request,
      respondWith() {
        assert.fail('Unexpected request intercepted');
      },
    });
});

test('incomplete offline installation removes only the incomplete new cache', async () => {
  const w = worker({ failInstall: true });
  await assert.rejects(lifecycle(w.handlers.install));
  assert.ok(!w.cachesByName.has(`${w.prefix}test-release`));
  assert.ok(w.cachesByName.has(`${w.prefix}old`));
  assert.ok(w.cachesByName.has('another-app-cache'));
});

test('a stale HTML response cannot replace the last working offline build', async () => {
  const w = worker({ htmlVersion: 'older-release' });
  await assert.rejects(lifecycle(w.handlers.install), /still updating/);
  assert.ok(w.cachesByName.has(`${w.prefix}old`));
  assert.ok(!w.cachesByName.has(`${w.prefix}test-release`));
});

test('only an explicit in-scope activation request skips the waiting phase', async () => {
  const w = worker();
  await lifecycle(w.handlers.install);
  assert.equal(w.skipped(), false);
  const send = (url, data) =>
    lifecycle((event) => w.handlers.message({ ...event, data, source: { url, postMessage() {} } }));
  await send('https://example.invalid/another-app/', 'sealed-activate');
  await send('https://example.invalid/custom-project/', 'sealed-version');
  assert.equal(w.skipped(), false);
  await send('https://example.invalid/custom-project/', 'sealed-activate');
  assert.equal(w.skipped(), true);
});

test('manifest keeps install scope relative and ships real icons and startup art', async () => {
  const root = new URL('../site/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root)));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) {
    const data = await readFile(new URL(icon.src, root));
    assert.equal(data.subarray(1, 4).toString(), 'PNG');
    assert.equal(data.readUInt32BE(16), Number(icon.sizes.split('x')[0]));
  }
  const html = await readFile(new URL('index.html', root), 'utf8');
  for (const [, file] of html.matchAll(/href="(\.\/pwa\/[^\"]+)"/g))
    await access(new URL(file, root));
  assert.ok((await readdir(new URL('pwa/', root))).length > 20);
});
