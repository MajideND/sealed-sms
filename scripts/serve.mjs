import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(
  fileURLToPath(
    new URL(process.argv.includes('--dist') ? '../dist/' : '../site/', import.meta.url),
  ),
);
const port = Number(process.env.PORT || 4178);
const host = '127.0.0.1';
const base = '/sealed-sms/';
const storageTests = process.argv.includes('--storage-test');
const testsRoot = fileURLToPath(new URL('../tests/', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Frame-Options', 'DENY');
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' });
    return response.end('Method not allowed');
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400);
    return response.end('Invalid path');
  }
  const fixtures = new Map([
    ['/__sealed_storage_test__/', 'storage-browser.html'],
    ['/__sealed_storage_test__/storage-browser.mjs', 'storage-browser.mjs'],
    ['/__sealed_vault_test__/', 'vault-browser.html'],
    ['/__sealed_vault_test__/vault-browser.mjs', 'vault-browser.mjs'],
  ]);
  if (storageTests && fixtures.has(pathname)) {
    const name = fixtures.get(pathname),
      script = name.endsWith('.mjs');
    let body = await readFile(path.join(testsRoot, name), 'utf8');
    if (script && process.argv.includes('--dist')) {
      const built = await readFile(path.join(root, 'index.html'), 'utf8');
      const directory = built.match(/\.\/(assets-[a-f0-9]{16})\//)?.[1];
      body = body.replaceAll('/sealed-sms/assets/', `/sealed-sms/${directory}/`);
    }
    response.writeHead(200, {
      'Content-Type': script ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
    });
    return response.end(request.method === 'HEAD' ? undefined : body);
  }
  if (pathname === '/' || pathname === '/sealed-sms') {
    response.writeHead(302, { Location: base });
    return response.end();
  }
  if (!pathname.startsWith(base)) {
    response.writeHead(404);
    return response.end('Not found');
  }
  const relative = pathname.slice(base.length) || 'index.html';
  if (relative.split('/').some((part) => part.startsWith('.')) || relative.includes('\\')) {
    response.writeHead(404);
    return response.end('Not found');
  }
  const file = path.resolve(root, relative);
  if (!file.startsWith(`${root}${path.sep}`)) {
    response.writeHead(404);
    return response.end('Not found');
  }
  try {
    if (!(await stat(file)).isFile()) throw new Error('Not a file');
    const body = await readFile(file);
    response.writeHead(200, {
      'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
      'Content-Length': body.length,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});
server.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, host, () =>
  console.log(`Sealed is ready: http://${host}:${port}${base}\nServing ${root}\nCtrl+C to stop.`),
);
