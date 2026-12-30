import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
const script = (
  await Promise.all(
    [
      'sms-tool.js',
      'emoji-picker.js',
      'qr-controller.js',
      'vault-controller.js',
      'pwa-controller.js',
      'updates.js',
    ].map((file) => readFile(new URL(`../site/assets/${file}`, import.meta.url), 'utf8')),
  )
).join('\n');

test('all controller elements exist once and static assets resolve below a Pages project path', async () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'Duplicate HTML ids');
  for (const [, id] of script.matchAll(/\$\('([^']+)'\)/g))
    assert.ok(ids.includes(id), `Missing #${id}`);
  for (const [, link] of html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)) {
    await access(path.join(root, 'site', link));
    assert.ok(
      new URL(link, 'https://someone.github.io/a-different-project/').pathname.startsWith(
        '/a-different-project/assets/',
      ),
    );
  }
  assert.doesNotMatch(html, /(?:src|href)="\/assets\//);
  assert.doesNotMatch(html, /<script[^>]+src="https?:/);
  assert.doesNotMatch(html, /<link[^>]+href="https?:/);
});

test('install dialog keeps its close icon when the interface language changes', () => {
  const dialog = html.match(/<dialog[^>]+id="install-dialog"[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(dialog);
  const button = dialog.match(/<button[^>]+data-close-dialog[^>]*>[\s\S]*?<\/button>/)?.[0];
  assert.ok(button);
  assert.match(button, /data-i18n-aria-label="Close"/);
  assert.doesNotMatch(button, /data-i18n=/);
  assert.match(button, />\s*×\s*<\/button>/);
});

test('message workspace has restrictive local-only policy and accurate privacy boundaries', () => {
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /form-action 'none'/);
  assert.match(html, /script-src 'self'/);
  assert.doesNotMatch(html, /unsafe-inline|unsafe-eval|\bonclick=/);
  assert.match(html, /no forward secrecy/);
  assert.match(html, /share an origin/);
  assert.match(html, /not a password lock/);
  assert.match(html, /Recovery words restore new identities/);
  assert.match(html, /manifest-src 'self'/);
  assert.match(html, /worker-src 'self'/);
});

test('build emits only static assets and supports a GitHub Pages project subdirectory', async () => {
  const result = spawnSync(process.execPath, ['scripts/build.mjs'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  const built = await readFile(path.join(root, 'dist/index.html'), 'utf8');
  const assetDirectory = built.match(/\.\/(assets-[a-f0-9]{16})\//)?.[1];
  assert.ok(assetDirectory, 'Built assets need a content-versioned directory');
  const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const worker = await readFile(path.join(root, 'dist/sw.js'), 'utf8');
  const build = worker.match(/const VERSION = '([a-f0-9]{20})'/)?.[1];
  assert.ok(build);
  assert.ok(worker.includes(`const RELEASE = '${version}'`));
  assert.equal(
    built.replaceAll(`./${assetDirectory}/`, './assets/'),
    html
      .replace('name="sealed-build" content="dev"', `name="sealed-build" content="${build}"`)
      .replace('dir="ltr">dev</span>', `dir="ltr">v${version}</span>`),
  );
  const refresh = await readFile(path.join(root, 'dist/update.html'), 'utf8');
  assert.equal(refresh.replace('<meta name="robots" content="noindex" />', ''), built);
  assert.ok(!worker.includes('update.html'));
  for (const file of [
    'sms-tool.js',
    'emoji-picker.js',
    'chat-pattern.svg',
    'chat.css',
    'sms-crypto.js',
    'locales/fa.js',
    'vendor/noble-ciphers/chacha.js',
  ]) {
    await access(path.join(root, 'dist', assetDirectory, file));
  }
  assert.equal(
    new URL('../', `https://someone.github.io/sealed-sms/${assetDirectory}/sms-store.js`).pathname,
    '/sealed-sms/',
  );
  await assert.rejects(access(path.join(root, 'dist/assets')));
  await access(path.join(root, 'dist/.nojekyll'));
  await assert.rejects(access(path.join(root, 'dist/.github')));
  await assert.rejects(access(path.join(root, 'dist/tests')));
  await assert.rejects(access(path.join(root, 'dist/README.md')));
});
