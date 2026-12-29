import { cp, mkdir, rm, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const site = path.join(root, 'site');
const output = path.join(root, 'dist');
const html = await readFile(path.join(site, 'index.html'), 'utf8');
if (/\{\{|@include|https?:\/\/[^"']+\.(?:js|css)/i.test(html)) {
  throw new Error('The static app must not contain template directives or remote executable assets.');
}
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(site, output, { recursive: true });
await writeFile(path.join(output, '.nojekyll'), '');
const assets = await readdir(path.join(output, 'assets'));
console.log(`Built dist/ with ${assets.length} local assets. No dependency installation or server required.`);
