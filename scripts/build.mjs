import { cp, mkdir, rm, readdir, readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const site = path.join(root, 'site');
const output = path.join(root, 'dist');
const html = await readFile(path.join(site, 'index.html'), 'utf8');
if (/\{\{|@include|https?:\/\/[^"']+\.(?:js|css)/i.test(html)) {
  throw new Error(
    'The static app must not contain template directives or remote executable assets.',
  );
}
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(site, output, { recursive: true });
// Keep relative imports and the browser storage namespace stable across releases.
const hash = createHash('sha256');
async function hashAssets(directory, relative = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const entry of entries) {
    const name = path.posix.join(relative, entry.name);
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await hashAssets(file, name);
    } else {
      hash
        .update(name)
        .update('\0')
        .update(await readFile(file))
        .update('\0');
    }
  }
}
await hashAssets(path.join(output, 'assets'));
const assetDirectory = `assets-${hash.digest('hex').slice(0, 16)}`;
await rename(path.join(output, 'assets'), path.join(output, assetDirectory));
await writeFile(
  path.join(output, 'index.html'),
  html.replaceAll('./assets/', `./${assetDirectory}/`),
);
await writeFile(path.join(output, '.nojekyll'), '');
const assets = await readdir(path.join(output, assetDirectory));
console.log(
  `Built dist/ with ${assets.length} local assets. No dependency installation or server required.`,
);
