// npm run crowd -- 60
// Plays one quick game with a room full of phones on real sockets, cutting connections as it goes.
import WebSocket from 'ws';
import { startServer } from '../server.mjs';
import { Game } from '../game.mjs';

const PHONES = Number(process.argv[2]) || 60;
const QUICK = { seat: 3000, role: 2000, choose: 3000, chooseMin: 1500, reveal: 1500, argue: 2000, vote: 5000 };

const server = await startServer({
  port: 0,
  key: 'crowd',
  quiet: true,
  game: new Game({ now: Date.now(), time: QUICK }),
});
const address = `ws://127.0.0.1:${server.port}/ws`;
const verdictTimes = [];
const problems = new Set();
let cuts = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const randomBelow = (n) => Math.floor(Math.random() * n);
const check = (ok, problem) => ok || problems.add(problem);

async function waitFor(condition, ms) {
  const deadline = Date.now() + ms;
  while (!condition() && Date.now() < deadline) await sleep(50);
}

class Phone {
  constructor(id) {
    this.id = id;
    this.token = '';
    this.seats = new Set();
    this.verdict = null;
    this.finished = false;
    this.connect();
  }

  connect() {
    const socket = new WebSocket(address);
    this.socket = socket;
    socket.on('open', () => this.send({ t: 'hi', token: this.token }));
    socket.on('error', () => {});
    socket.on('message', (data) => this.receive(JSON.parse(data)));
    socket.on('close', () => {
      if (!this.finished) setTimeout(() => this.connect(), 300);
    });
  }

  send(message) {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  soon(message) {
    setTimeout(() => this.send(message), randomBelow(1500));
  }

  receive(message) {
    if (message.t === 'you') this.token = message.token;
    if (message.t === 'join') {
      check(!this.token, `phone ${this.id} lost its seat`);
      this.send({ t: 'join', name: `Guest ${this.id % 20}` });
    }
    if (message.t === 'view') this.play(message);
  }

  play(view) {
    if (view.table) this.seats.add(`${view.table}:${view.seat}`);
    if (view.phase === 'role') this.melter = view.melter;
    if (view.phase === 'choose' && view.crew.includes(view.seat) && !view.pressed) {
      this.soon({ t: 'press', choice: this.melter ? 'melt' : 'cool' });
    }
    if (view.phase === 'vote' && view.vote === null) {
      const players = view.names.length;
      this.soon({ t: 'vote', seat: (view.seat + 1 + randomBelow(players - 1)) % players });
    }
    if (view.phase === 'verdict' && !this.verdict) {
      this.verdict = view;
      verdictTimes.push(Date.now());
    }
  }
}

const phones = Array.from({ length: PHONES }, (_, id) => new Phone(id));
await waitFor(() => server.game.people.size === PHONES, 5000);
check(server.game.people.size === PHONES, `only ${server.game.people.size} of ${PHONES} joined`);

server.game.start();
const cutting = setInterval(() => {
  if (['suspense', 'verdict'].includes(server.game.phase)) return;
  phones[randomBelow(PHONES)].socket.terminate();
  cuts++;
}, 400);
await waitFor(() => phones.every((phone) => phone.verdict), 60000);
clearInterval(cutting);

const tables = new Map();
for (const phone of phones) {
  check(phone.verdict, `phone ${phone.id} never saw a verdict`);
  check(phone.seats.size === 1, `phone ${phone.id} sat in ${phone.seats.size} seats`);
  if (phone.verdict) tables.set(phone.verdict.table, [...(tables.get(phone.verdict.table) || []), phone]);
}
for (const [number, seated] of tables) {
  const verdicts = new Set(seated.map(({ verdict }) => `${verdict.who} ${verdict.melterWins}`));
  check(seated.filter((phone) => phone.melter).length === 1, `table ${number} doesn't have exactly one Melter`);
  check(verdicts.size === 1, `table ${number} disagrees about the verdict`);
}

console.log(`${PHONES} phones at ${tables.size} tables, ${cuts} connections cut`);
console.log(`The verdict reached every phone within ${Math.max(...verdictTimes) - Math.min(...verdictTimes)} ms`);
console.log(problems.size ? `Problems:\n${[...problems].join('\n')}` : 'No problems');

for (const phone of phones) phone.finished = true;
await server.close();
process.exit(problems.size ? 1 : 0);
