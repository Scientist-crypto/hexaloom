import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Game } from './game.mjs';
import { lanAddress } from './address.mjs';
import { openRoom } from './room.mjs';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PAGES = { '/': 'index.html', '/host': 'host.html' };
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
};
const CONTENT_POLICY = [
  "default-src 'self'",
  "connect-src 'self' ws: wss:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

function newKey() {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789'; // nothing that looks like something else
  return Array.from({ length: 6 }, () => letters[crypto.randomInt(letters.length)]).join('');
}

function serveFile(url, req, res) {
  const file = PAGES[url] || (/^\/[a-z-]+\.(js|css|woff2)$/.test(url) && url.slice(1));
  if (!file || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end('Nothing here.');
  fs.readFile(path.join(publicDir, file), (err, data) => {
    if (err) return res.writeHead(404).end('Nothing here.');
    const ext = path.extname(file);
    res.writeHead(200, {
      'content-type': TYPES[ext],
      'content-security-policy': CONTENT_POLICY,
      'cache-control': ext === '.woff2' ? 'max-age=86400' : 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

export async function startServer({
  port = 8080,
  key = newKey(),
  publicUrl,
  dev = false,
  quiet = false,
  game = new Game({ now: Date.now() }),
} = {}) {
  const devTools = dev ? await import('./dev/tools.mjs') : null;
  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    if (!devTools?.serve(url, res)) serveFile(url, req, res);
  });
  const room = openRoom({ server, game, key, publicUrl, devTools });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, resolve);
  });
  const actualPort = server.address().port;

  if (!quiet) {
    const local = publicUrl || `http://localhost:${actualPort}`;
    console.log(`
Host page   ${local}/host#${key}
Players     ${publicUrl || `http://${lanAddress()}:${actualPort}`}
Host key    ${key}`);
    if (dev) console.log(`\nDev mode: bots and a fake chip on the host page, every phone screen at ${local}/sheet`);
  }

  const close = async () => {
    room.close();
    await new Promise((resolve) => server.close(resolve));
  };
  return { port: actualPort, key, game, close };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer({
    port: Number(process.env.PORT) || 8080,
    key: process.env.HOST_KEY || undefined,
    publicUrl: (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL)?.replace(/\/$/, '') || undefined,
    dev: process.argv.includes('--dev'),
  }).catch((err) => {
    console.error(err.code === 'EADDRINUSE' ? 'That port is busy. Try PORT=8081 npm start' : err);
    process.exit(1);
  });
}
