// The whole game, with no network and no clock of its own. The server calls tick(now),
// then sends each person the view made for them. Secrets stay secret because views leave them out.
import crypto from 'node:crypto';
import { cleanName, uniqueName, funnyName } from './names.mjs';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROUNDS,
  countVotes,
  decide,
  pickCrews,
  secureRandom,
  shuffle,
  splitTables,
} from './rules.mjs';

/** Milliseconds. */
const TIME = {
  seat: 45000,
  seatOne: 7000, // with a single table nobody has to go looking for it
  role: 12000,
  choose: 12000,
  chooseMin: 4000,
  reveal: 7000,
  argue: 30000,
  vote: 15000,
  voteGrace: 1500, // time to change your mind once everyone has voted
  suspense: 4000,
  pickWait: 1500,
  verdictWait: 6000,
  lobbyGrace: 20000,
};

export class Game {
  constructor({ random = secureRandom, time = {}, now = 0 } = {}) {
    this.random = random;
    this.time = { ...TIME, ...time };
    this.now = now;
    this.people = new Map(); // token -> person
    this.phase = 'lobby';
    this.began = now;
    this.ends = 0;
    this.round = 0;
    this.tables = [];
    this.everyoneVotedAt = 0;
    this.chip = false;
    this.waiting = null; // the question the chip has yet to answer
    this.nextId = 1;
    this.toChip = () => {}; // set by the server
  }

  /* People */

  names() {
    return [...this.people.values()].map((person) => person.name);
  }

  suggestName() {
    return funnyName(this.names(), this.random);
  }

  online() {
    return [...this.people.values()].filter((person) => person.online);
  }

  join(rawName, bot = false) {
    if (this.people.size >= MAX_PLAYERS) return null;
    const person = {
      token: crypto.randomBytes(16).toString('hex'),
      name: uniqueName(cleanName(rawName) || this.suggestName(), this.names()),
      online: true,
      seen: this.now,
      table: null,
      seat: -1,
      bot,
    };
    this.people.set(person.token, person);
    return person;
  }

  comeBack(token) {
    const person = this.people.get(token);
    if (!person) return null;
    person.online = true;
    person.seen = this.now;
    return person;
  }

  goAway(person) {
    person.online = false;
    person.seen = this.now;
  }

  /* Host controls */

  start() {
    const players = this.online();
    if (this.phase !== 'lobby' || players.length < MIN_PLAYERS) return false;
    const sizes = splitTables(players.length);
    const queue = shuffle(players, this.random);
    this.tables = sizes.map((size, i) => this.makeTable(i + 1, queue.splice(0, size)));
    this.round = 0;
    this.askChip('pick', { tables: sizes }, this.time.pickWait);
    this.enter('seat', sizes.length > 1 ? this.time.seat : this.time.seatOne);
    return true;
  }

  makeTable(number, seats) {
    const table = {
      number,
      seats,
      melter: -1,
      crews: pickCrews(seats.length, this.random),
      presses: new Map(), // seat -> 'cool' or 'melt', this round only
      rounds: [],
      votes: seats.map(() => null),
      accused: null,
      result: null,
    };
    seats.forEach((person, seat) => Object.assign(person, { table, seat }));
    return table;
  }

  /** The host can cut the walking and the arguing short, nothing else. */
  skip() {
    if (this.phase === 'seat' && this.meltersPicked()) this.enter('role', this.time.role);
    else if (this.phase === 'argue') this.enter('vote', this.time.vote);
    else return false;
    return true;
  }

  again() {
    if (this.phase === 'lobby') return false;
    for (const person of this.people.values()) {
      Object.assign(person, { table: null, seat: -1 });
      if (!person.online) this.people.delete(person.token);
    }
    this.tables = [];
    this.waiting = null;
    this.round = 0;
    this.enter('lobby', 0);
    this.toChip({ c: 'idle' });
    return true;
  }

  /* The chip answers in time, or the laptop does */

  askChip(kind, question, patience) {
    const id = this.nextId++;
    this.waiting = { kind, id, until: this.now + patience };
    if (this.chip) this.toChip({ c: kind, id, ...question });
    else if (kind === 'pick') this.setMelters(null);
  }

  fromChip(message) {
    const { waiting } = this;
    if (!waiting || message?.e !== waiting.kind || message.id !== waiting.id) return false;
    if (waiting.kind === 'pick') this.setMelters(this.validSeats(message.seats) ? message.seats : null);
    else this.finish(); // the chip only sets the moment: the server's own record decides who wins
    return true;
  }

  validSeats(seats) {
    return (
      Array.isArray(seats) &&
      seats.length === this.tables.length &&
      seats.every((seat, i) => Number.isInteger(seat) && seat >= 0 && seat < this.tables[i].seats.length)
    );
  }

  setMelters(seats) {
    this.waiting = null;
    this.tables.forEach((table, i) => {
      table.melter = seats ? seats[i] : Math.floor(this.random() * table.seats.length);
    });
  }

  meltersPicked() {
    return this.tables.every((table) => table.melter >= 0);
  }

  /* Phases */

  enter(phase, duration) {
    this.phase = phase;
    this.began = this.now;
    this.ends = duration ? this.now + duration : 0;
  }

  tick(now) {
    this.now = now;
    if (this.waiting && now >= this.waiting.until) {
      if (this.waiting.kind === 'pick') this.setMelters(null);
      else this.finish();
    }
    const timeUp = this.ends > 0 && now >= this.ends;
    switch (this.phase) {
      case 'lobby':
        this.forgetLeavers();
        break;
      case 'seat':
        if (timeUp && this.meltersPicked()) this.enter('role', this.time.role);
        break;
      case 'role':
        if (timeUp) this.startRound();
        break;
      case 'choose':
        if (timeUp || (now - this.began >= this.time.chooseMin && this.everyonePressed())) this.endRound();
        break;
      case 'reveal':
        if (!timeUp) break;
        this.round++;
        if (this.round < ROUNDS) this.startRound();
        else this.enter('argue', this.time.argue);
        break;
      case 'argue':
        if (timeUp) this.enter('vote', this.time.vote);
        break;
      case 'vote':
        if (timeUp || this.votesSettled()) this.closeVote();
        break;
      case 'suspense':
        if (timeUp) this.finish();
        break;
    }
  }

  forgetLeavers() {
    for (const person of this.people.values()) {
      if (!person.online && this.now - person.seen > this.time.lobbyGrace) this.people.delete(person.token);
    }
  }

  crewOf(table) {
    return table.crews[this.round];
  }

  startRound() {
    for (const table of this.tables) table.presses = new Map();
    this.enter('choose', this.time.choose);
  }

  everyonePressed() {
    return this.tables.every((table) =>
      this.crewOf(table).every((seat) => table.presses.has(seat) || !table.seats[seat].online),
    );
  }

  endRound() {
    for (const table of this.tables) {
      table.rounds.push({ crew: this.crewOf(table), melted: table.presses.get(table.melter) === 'melt' });
    }
    this.enter('reveal', this.time.reveal);
  }

  votesSettled() {
    const everyoneVoted = this.tables.every((table) =>
      table.seats.every((person, seat) => table.votes[seat] !== null || !person.online),
    );
    if (!everyoneVoted) this.everyoneVotedAt = 0;
    else if (!this.everyoneVotedAt) this.everyoneVotedAt = this.now;
    return everyoneVoted && this.now - this.everyoneVotedAt >= this.time.voteGrace;
  }

  closeVote() {
    this.everyoneVotedAt = 0;
    for (const table of this.tables) table.accused = countVotes(table.votes, table.seats.length);
    this.enter('suspense', this.chip ? 0 : this.time.suspense);
    this.askChip('verdict', { accused: this.tables.map((table) => table.accused) }, this.time.verdictWait);
  }

  finish() {
    if (this.phase !== 'suspense') return;
    this.waiting = null;
    for (const table of this.tables) {
      const melts = table.rounds.filter((round) => round.melted).length;
      table.result = decide(table.accused, table.melter, melts);
    }
    this.enter('verdict', 0);
  }

  /* Players */

  /** Returns 'ok', 'no' when a Chocolatier tries to melt, or null when there is nothing to press. */
  press(person, choice) {
    const { table, seat } = person;
    if (this.phase !== 'choose' || !table) return null;
    if (!this.crewOf(table).includes(seat) || table.presses.has(seat)) return null;
    if (choice !== 'melt' && choice !== 'cool') return null;
    if (choice === 'melt' && seat !== table.melter) return 'no';
    table.presses.set(seat, choice);
    return 'ok';
  }

  vote(person, seat) {
    const { table } = person;
    if (this.phase !== 'vote' || !table || seat === person.seat) return false;
    if (!Number.isInteger(seat) || seat < 0 || seat >= table.seats.length) return false;
    table.votes[person.seat] = seat;
    return true;
  }

  /* What each screen is told */

  timeLeft() {
    return this.ends ? Math.max(0, this.ends - this.now) : 0;
  }

  viewFor(person) {
    const view = { t: 'view', phase: this.phase, name: person.name, left: this.timeLeft() };
    if (this.phase === 'lobby') return { ...view, count: this.online().length };

    const { table, seat } = person;
    if (!table) return { ...view, phase: 'late' };
    Object.assign(view, {
      table: table.number,
      tables: this.tables.length,
      seat,
      names: table.seats.map((other) => other.name),
    });
    if (this.phase === 'seat') return view;
    if (this.phase === 'role') return { ...view, melter: seat === table.melter };

    Object.assign(view, { round: this.round, rounds: table.rounds });
    switch (this.phase) {
      case 'choose':
        return { ...view, crew: this.crewOf(table), pressed: table.presses.has(seat) };
      case 'vote':
        return { ...view, vote: table.votes[seat] };
      case 'suspense':
        return { ...view, accused: table.accused };
      case 'verdict': {
        const tied = table.accused < 0 && table.votes.some((vote) => vote !== null);
        return { ...view, accused: table.accused, who: table.melter, tied, ...table.result };
      }
      default:
        return view;
    }
  }

  hostView() {
    const view = { t: 'host', phase: this.phase, left: this.timeLeft(), round: this.round };
    const online = this.online();
    if (this.phase === 'lobby') return { ...view, count: online.length, names: online.map((person) => person.name) };
    return {
      ...view,
      waiting: online.filter((person) => !person.table).length,
      tables: this.tables.map((table) => ({
        number: table.number,
        size: table.seats.length,
        melts: table.rounds.map((round) => round.melted),
        ...(this.phase === 'verdict' && {
          melter: table.seats[table.melter].name,
          caught: table.result.caught,
          melterWins: table.result.melterWins,
        }),
      })),
    };
  }
}
