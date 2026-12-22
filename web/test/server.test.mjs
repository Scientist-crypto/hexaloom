// Real sockets against a real server, with the game speeded up.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server.mjs';
import { Game } from '../game.mjs';

const KEY = 'sesame';
const QUICK = {
  seat: 500,
  seatOne: 400,
  role: 500,
  choose: 600,
  chooseMin: 200,
  reveal: 300,
  argue: 500,
  vote: 900,
  voteGrace: 150,
  suspense: 400,
  pickWait: 300,
  verdictWait: 900,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isView = (message) => message.t === 'view' || message.t === 'host';

class Client {
  constructor(port, firstMessage) {
    this.messages = [];
    this.onView = () => {};
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.socket.on('open', () => this.send(firstMessage));
    this.socket.on('error', () => {});
    this.socket.on('message', (data) => {
      const message = JSON.parse(data);
      this.messages.push(message);
      if (message.t === 'you') this.token = message.token;
      if (isView(message)) this.onView(message);
    });
  }

  get views() {
    return this.messages.filter(isView);
  }

  send(message) {
    this.socket.send(JSON.stringify(message));
  }

  async receives(condition) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const message = this.messages.find(condition);
      if (message) return message;
      await sleep(15);
    }
    throw new Error(`Gave up waiting. The last message was ${JSON.stringify(this.messages.at(-1))}`);
  }

  reaches(phase) {
    return this.receives((message) => isView(message) && message.phase === phase);
  }
}

/** Runs a test against its own server, and closes it whatever happens. */
async function withServer(run, { time, ...options } = {}) {
  const game = new Game({ now: Date.now(), time: { ...QUICK, ...time } });
  const server = await startServer({ port: 0, key: KEY, quiet: true, game, ...options });
  const visit = (firstMessage) => new Client(server.port, firstMessage);
  const join = async (name) => {
    const phone = visit({ t: 'hi' });
    await phone.receives(({ t }) => t === 'join');
    phone.send({ t: 'join', name });
    await phone.reaches('lobby');
    return phone;
  };
  const joinMany = async (count) => {
    const phones = [];
    for (let i = 0; i < count; i++) phones.push(await join('Sam'));
    return phones;
  };
  const openHost = async () => {
    const host = visit({ t: 'host', key: KEY });
    await host.receives(({ t }) => t === 'welcome');
    return host;
  };
  try {
    await run({ game, port: server.port, visit, join, joinMany, openHost });
  } finally {
    await server.close();
  }
}

// Each test has its own server, so they can run side by side.
describe('server', { concurrency: true }, () => {
  test('nothing secret reaches another phone or the host page before the verdict', () =>
    withServer(async ({ joinMany, openHost }) => {
      const host = await openHost();
      const phones = await joinMany(12);
      for (const phone of phones) {
        phone.onView = (view) => {
          if (view.phase === 'role') phone.isMelter = view.melter;
          if (view.phase === 'choose' && view.crew.includes(view.seat) && !view.pressed) {
            phone.send({ t: 'press', choice: phone.isMelter ? 'melt' : 'cool' });
          }
          if (view.phase === 'vote' && view.vote === null) {
            phone.send({ t: 'vote', seat: (view.seat + 1) % view.names.length });
          }
        };
      }
      host.send({ t: 'start' });
      await Promise.all([host, ...phones].map((client) => client.reaches('verdict')));
      assert.equal(phones.filter((phone) => phone.isMelter).length, 2);

      const allowed = new Set(
        't phase left name count names table tables seat melter round rounds crew pressed vote accused'.split(' '),
      );
      for (const phone of phones) {
        for (const view of phone.views.filter(({ phase }) => phase !== 'verdict')) {
          for (const key of Object.keys(view)) assert.ok(allowed.has(key), `${key} was sent during ${view.phase}`);
          if ('melter' in view) assert.equal(view.phase, 'role');
          for (const round of view.rounds ?? []) assert.deepEqual(Object.keys(round), ['crew', 'melted']);
        }
        const everything = JSON.stringify(phone.messages);
        for (const other of phones) if (other !== phone) assert.ok(!everything.includes(other.token));
      }
      for (const view of host.views.filter(({ phase }) => phase !== 'verdict')) {
        assert.doesNotMatch(JSON.stringify(view), /melter|pressed|votes|crew|token|choice/i);
      }
    }));

  test('a Chocolatier who presses MELT is refused, and only they hear about it', () =>
    withServer(async ({ joinMany, openHost }) => {
      const host = await openHost();
      const phones = await joinMany(5);
      for (const phone of phones) {
        phone.onView = (view) => {
          if (view.phase === 'role') phone.isMelter = view.melter;
          if (phone.isMelter || phone.hasTried || view.phase !== 'choose' || !view.crew.includes(view.seat)) return;
          phone.hasTried = true;
          phone.send({ t: 'press', choice: 'melt' });
        };
      }
      host.send({ t: 'start' });
      const verdicts = await Promise.all(phones.map((phone) => phone.reaches('verdict')));
      for (const phone of phones) {
        const refusals = phone.messages.filter(({ t }) => t === 'no').length;
        assert.equal(refusals, phone.isMelter ? 0 : 1);
      }
      assert.ok(verdicts[0].rounds.every(({ melted }) => !melted));
    }));

  test('a dropped phone gets its seat back, and a second tab takes over from the first', () =>
    withServer(
      async ({ visit, joinMany, openHost }) => {
        const host = await openHost();
        const phones = await joinMany(6);
        const [phone] = phones;
        assert.equal(new Set(phones.map(({ views }) => views[0].name)).size, 6);

        host.send({ t: 'start' });
        const before = await phone.reaches('choose');
        phone.socket.terminate();
        await sleep(100);
        const returning = visit({ t: 'hi', token: phone.token });
        const after = await returning.reaches('choose');
        for (const key of ['name', 'seat', 'table', 'crew']) assert.deepEqual(after[key], before[key]);

        const secondTab = visit({ t: 'hi', token: phone.token });
        await secondTab.reaches('choose');
        await returning.receives(({ t }) => t === 'moved');
      },
      { time: { choose: 1200, chooseMin: 1200 } },
    ));

  test('the game goes on without someone who leaves, and a latecomer plays the next one', () =>
    withServer(async ({ visit, joinMany, openHost }) => {
      const host = await openHost();
      const phones = await joinMany(6);
      host.send({ t: 'start' });
      await phones[0].reaches('role');
      phones[0].socket.terminate();

      const latecomer = visit({ t: 'hi', token: 'unknown' });
      await latecomer.receives(({ t }) => t === 'join');
      latecomer.send({ t: 'join', name: 'Late' });
      await latecomer.reaches('late');
      await Promise.all([host.reaches('verdict'), phones[1].reaches('verdict')]);
      host.send({ t: 'again' });
      await latecomer.reaches('lobby');
    }));

  test('host controls need the key', () =>
    withServer(async ({ game, visit, joinMany }) => {
      const [phone] = await joinMany(6);
      const stranger = visit({ t: 'host', key: 'éééééé' });
      await stranger.receives(({ t }) => t === 'bad-key');
      for (const client of [phone, stranger]) {
        client.send({ t: 'start' });
        client.send({ t: 'chip', on: true });
      }
      await sleep(200);
      assert.equal(game.phase, 'lobby');
      assert.equal(game.chip, false);
      assert.equal(stranger.views.length, 0);
    }));

  test('guessing the host key over and over gets cut off', () =>
    withServer(async ({ visit }) => {
      const guesser = visit({ t: 'host', key: 'first guess' });
      const cutOff = new Promise((resolve) => guesser.socket.on('close', resolve));
      await guesser.receives(({ t }) => t === 'bad-key');
      for (let i = 0; i < 20; i++) guesser.send({ t: 'host', key: `guess ${i}` });
      await cutOff;
    }));

  test('nonsense does no harm', () =>
    withServer(async ({ game, visit, openHost }) => {
      const nonsense = [null, 7, {}, [], 'x'.repeat(1500), '__proto__', '\u202e<b>', -1, 1e99, true];
      for (const t of ['hi', 'join', 'press', 'vote', 'host', 'constructor', '__proto__']) {
        const phone = visit({ t: 'hi' });
        await phone.receives((message) => message.t === 'join');
        for (const value of nonsense) {
          phone.send({ t, token: value, name: value, choice: value, seat: value, key: value });
          phone.send(value);
        }
        phone.socket.send('not json');
      }
      const host = await openHost();
      host.send({ t: 'chip', on: true });
      for (const value of nonsense) host.send({ t: 'line', line: value });
      await sleep(200);
      assert.equal(game.phase, 'lobby');
      await openHost(); // still answering
    }));

  for (const dev of [false, true]) {
    test(`bots and the screen sheet are ${dev ? 'there in' : 'missing outside'} dev mode`, () =>
      withServer(
        async ({ game, port, openHost }) => {
          const status = async (url) => (await fetch(`http://127.0.0.1:${port}${url}`)).status;
          for (const url of ['/dev.js', '/sheet', '/screen/vote']) assert.equal(await status(url), dev ? 200 : 404);
          for (const url of ['/server.mjs', '/..%2fserver.mjs']) assert.equal(await status(url), 404);
          const host = await openHost();
          host.send({ t: 'bots', count: 5 });
          await sleep(150);
          assert.equal(game.people.size, dev ? 5 : 0);
        },
        { dev },
      ));
  }

  for (const answers of [true, false]) {
    test(`a chip that ${answers ? 'answers picks the Melter' : 'says nothing is not waited for'}`, () =>
      withServer(async ({ joinMany, openHost }) => {
        const host = await openHost();
        const [phone] = await joinMany(5);
        const questions = [];
        host.socket.on('message', (data) => {
          const { t, line } = JSON.parse(data);
          if (t !== 'serial') return;
          questions.push(line.c);
          if (!answers) return;
          if (line.c === 'pick') host.send({ t: 'line', line: { e: 'pick', id: line.id, seats: [4] } });
          if (line.c === 'verdict') host.send({ t: 'line', line: { e: 'verdict', id: line.id, guilty: [false] } });
        });
        host.send({ t: 'chip', on: true });
        host.send({ t: 'start' });
        const verdict = await phone.reaches('verdict');
        assert.deepEqual(questions, ['pick', 'verdict']);
        if (answers) assert.equal(verdict.who, 4);
      }));
  }
});
