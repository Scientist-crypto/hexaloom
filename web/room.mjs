// Connects phones and host pages to the game. Every message is JSON with its type in `t`.
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { lanAddress, qrRows } from './address.mjs';

const TICK = 100;
const HEARTBEAT = 4000;
const WRONG_KEY_DELAY = 700;
const MAX_WRONG_KEYS = 20;

function send(socket, message) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
}

const hash = (text) => crypto.createHash('sha256').update(text).digest();

export function openRoom({ server, game, key, publicUrl, devTools }) {
  const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
  const phones = new Map(); // person -> socket
  const hosts = new Set();

  const isKey = (guess) => typeof guess === 'string' && crypto.timingSafeEqual(hash(guess), hash(key));
  const chipHost = () => [...hosts].find((host) => host.hasChip);
  const updateChip = () => {
    game.chip = Boolean(chipHost());
  };
  game.toChip = (line) => {
    const host = chipHost();
    if (host) send(host, { t: 'serial', line });
  };

  /** Sends a view only if something besides the countdown changed. The page counts down by itself. */
  function sendView(socket, view) {
    const signature = JSON.stringify({ ...view, left: game.ends });
    if (socket.lastView === signature) return;
    socket.lastView = signature;
    send(socket, view);
  }

  function publish() {
    for (const [person, socket] of phones) sendView(socket, game.viewFor(person));
    for (const socket of hosts) sendView(socket, game.hostView());
  }

  /** What to print under the QR code. A host page on localhost still needs an address phones can reach. */
  function joinAddress(req) {
    if (publicUrl) return publicUrl;
    const { host = '' } = req.headers;
    if (/^(localhost|127\.|\[::1\])/.test(host)) return `http://${lanAddress()}:${server.address().port}`;
    const secure = req.headers['x-forwarded-proto'] === 'https';
    return `${secure ? 'https' : 'http'}://${host}`;
  }

  function seat(socket, person) {
    const previous = phones.get(person);
    if (previous && previous !== socket) {
      previous.person = null;
      send(previous, { t: 'moved' });
      previous.close();
    }
    socket.person = person;
    socket.lastView = '';
    phones.set(person, socket);
    send(socket, { t: 'you', token: person.token });
  }

  const fromPhone = {
    hi(socket, { token }) {
      const person = game.comeBack(token);
      if (person) seat(socket, person);
      else send(socket, { t: 'join', suggest: game.suggestName() });
    },
    another(socket) {
      send(socket, { t: 'suggest', name: game.suggestName() });
    },
    join(socket, { name }) {
      if (socket.person) return;
      const person = game.join(name);
      if (person) seat(socket, person);
      else send(socket, { t: 'full' });
    },
    press(socket, { choice }) {
      if (socket.person && game.press(socket.person, choice) === 'no') send(socket, { t: 'no' });
    },
    vote(socket, message) {
      if (socket.person) game.vote(socket.person, message.seat);
    },
    host(socket, message) {
      if (!isKey(message.key)) {
        if (++socket.wrongKeys > MAX_WRONG_KEYS) return socket.terminate();
        return setTimeout(() => send(socket, { t: 'bad-key' }), WRONG_KEY_DELAY);
      }
      socket.isHost = true;
      hosts.add(socket);
      send(socket, { t: 'welcome', url: socket.joinAddress, qr: qrRows(socket.joinAddress), dev: Boolean(devTools) });
    },
  };

  const fromHost = {
    start: () => game.start(),
    skip: () => game.skip(),
    again: () => game.again(),
    chip(socket, { on }) {
      socket.hasChip = on === true;
      updateChip();
    },
    line(socket, { line }) {
      if (socket.hasChip) game.fromChip(line);
    },
    ...(devTools && { bots: (socket, { count }) => devTools.addBots(game, count) }),
  };

  function receive(socket, data) {
    if (--socket.budget < 0) {
      if (socket.budget < -200) socket.terminate();
      return;
    }
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    const handlers = socket.isHost ? fromHost : fromPhone;
    if (!message || typeof message.t !== 'string' || !Object.hasOwn(handlers, message.t)) return;
    game.now = Date.now();
    handlers[message.t](socket, message);
    publish();
  }

  function leave(socket) {
    if (hosts.delete(socket)) updateChip();
    if (phones.get(socket.person) === socket) {
      phones.delete(socket.person);
      game.now = Date.now();
      game.goAway(socket.person);
    }
    publish();
  }

  sockets.on('connection', (socket, req) => {
    socket.joinAddress = joinAddress(req);
    socket.alive = true;
    socket.wrongKeys = 0;
    socket.budget = 30; // messages allowed until the next heartbeat tops it up
    socket.on('pong', () => {
      socket.alive = true;
    });
    socket.on('error', () => {}); // a close event always follows
    socket.on('message', (data) => receive(socket, data));
    socket.on('close', () => leave(socket));
  });

  const clock = setInterval(() => {
    devTools?.playBots(game);
    game.tick(Date.now());
    publish();
  }, TICK);

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.alive) {
        socket.terminate();
        continue;
      }
      socket.alive = false;
      socket.budget = Math.min(60, Math.max(socket.budget, 0) + 40);
      socket.ping();
      send(socket, { t: 'beat' });
    }
  }, HEARTBEAT);

  return {
    close() {
      clearInterval(clock);
      clearInterval(heartbeat);
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
    },
  };
}
