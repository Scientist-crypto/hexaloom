// Loaded only by `npm run dev`.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCREENS } from './sample-screens.mjs';

export { addBots, playBots } from './bots.mjs';

const read = (file) => fs.readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');

/** Stands in for the server on /screen pages: shows one message, then keeps quiet. */
function fakeSocket(message) {
  return `<script>
    window.WebSocket = class {
      readyState = 1;
      constructor() {
        setTimeout(() => {
          this.onopen();
          this.onmessage({ data: ${JSON.stringify(JSON.stringify(message))} });
          ${message.peek ? "document.querySelector('.wrap').onpointerdown();" : ''}
          setInterval(() => this.onmessage({ data: '{"t":"beat"}' }), 4000);
        }, 50);
      }
      send() {}
      close() {}
    };
  </script>`;
}

function sheet() {
  const frames = Object.keys(SCREENS).map(
    (name) => `<div>${name}<iframe src="/screen/${encodeURIComponent(name)}"></iframe></div>`,
  );
  return `<!doctype html>
    <title>Every phone screen</title>
    <style>
      body { margin: 24px; background: #ddd; font: 13px system-ui; display: flex; flex-wrap: wrap; gap: 22px }
      div { zoom: .62 }
      iframe { display: block; width: 375px; height: 700px; margin-top: 5px; border: 0 }
    </style>
    ${frames.join('')}`;
}

/** Answers the dev-only addresses. Returns false for everything else. */
export function serve(url, res) {
  const reply = (type, body) => {
    res.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }).end(body);
    return true;
  };
  if (url === '/dev.js') return reply('text/javascript', read('host-buttons.js'));
  if (url === '/sheet') return reply('text/html', sheet());
  const name = url.startsWith('/screen/') && decodeURIComponent(url.slice('/screen/'.length));
  if (!name || !Object.hasOwn(SCREENS, name)) return false;
  return reply(
    'text/html',
    read('../public/index.html').replace('<script', () => `${fakeSocket(SCREENS[name])}<script`),
  );
}
