import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const root = resolve(process.cwd());
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json; charset=utf-8'
};

createServer(async (request, response) => {
  const url = new URL(request.url || '/', 'http://127.0.0.1:4173');
  if (url.pathname === '/api/config') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({
      supabaseUrl: 'https://coach-in-e2e.supabase.co',
      supabaseAnonKey: 'e2e-public-anon-key-for-tests-1234567890'
    }));
    return;
  }

  const invitationRoute = /^\/invitation\/[0-9a-f-]{36}\/?$/i.test(url.pathname);
  const relative = decodeURIComponent(url.pathname === '/' || invitationRoute ? '/index.html' : url.pathname);
  const file = resolve(root, '.' + relative);
  if (file !== root && !file.startsWith(root + sep)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    let body;
    let servedFile = file;
    try {
      body = await readFile(file);
    } catch {
      if (extname(file)) throw new Error('Static asset not found');
      servedFile = resolve(root, 'index.html');
      body = await readFile(servedFile);
    }
    response.writeHead(200, {
      'content-type': types[extname(servedFile)] || 'application/octet-stream',
      'cache-control': 'no-store'
    });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
}).listen(4173, '127.0.0.1');
