import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../game.mjs';

/** A game on a fake clock, with `players` people in the lobby. */
function newGame(players, { chip = false } = {}) {
  const game = new Game();
  const questions = []; // everything sent to the chip
  let now = 0;
  game.chip = chip;
  game.toChip = (question) => questions.push(question);
  const people = Array.from({ length: players }, (_, i) => game.join(`Player ${i}`));

  function run(ms) {
    const end = now + ms;
    while (now < end) game.tick((now += 100));
  }

  function runUntil(phase, round = null) {
    for (let i = 0; i < 5000; i++) {
      if (game.phase === phase && (round === null || game.round === round)) return;
      run(100);
    }
    assert.fail(`never reached ${phase}`);
  }

  /** The Melter melts the first `melts` times they are picked. Everyone else presses COOL. */
  function playRounds(melts) {
    for (let round = 0; round < 4; round++) {
      runUntil('choose', round);
      for (const table of game.tables) {
        const soFar = table.rounds.filter(({ melted }) => melted).length;
        for (const seat of table.crews[round]) {
          const choice = seat === table.melter && soFar < melts ? 'melt' : 'cool';
          assert.equal(game.press(table.seats[seat], choice), 'ok');
        }
      }
      runUntil('reveal', round);
    }
  }

  /** `choose(table, seat)` returns who that seat votes for, or null to stay silent. */
  function voteAll(choose) {
    runUntil('vote');
    for (const table of game.tables) {
      table.seats.forEach((person, seat) => {
        const suspect = choose(table, seat);
        if (suspect !== null) assert.ok(game.vote(person, suspect));
      });
    }
  }

  return { game, people, questions, run, runUntil, playRounds, voteAll };
}

const accuseMelter = (table, seat) => (seat === table.melter ? null : table.melter);

test('the Melter wins by melting twice and getting away', () => {
  const { game, playRounds, voteAll, runUntil } = newGame(6);
  game.start();
  playRounds(2);
  voteAll((table, seat) => [...table.seats.keys()].find((other) => other !== table.melter && other !== seat));
  runUntil('verdict');
  assert.equal(game.tables[0].result.melterWins, true);
});

test('Chocolatiers win by catching the Melter', () => {
  const { game, playRounds, voteAll, runUntil } = newGame(7);
  game.start();
  playRounds(4);
  voteAll(accuseMelter);
  runUntil('verdict');
  assert.equal(game.tables[0].result.caught, true);
  assert.equal(game.tables[0].result.melterWins, false);
});

test('Chocolatiers win if fewer than two rounds melted, even with nobody voted out', () => {
  const { game, playRounds, voteAll, runUntil } = newGame(5);
  game.start();
  playRounds(1);
  voteAll(() => null);
  runUntil('verdict');
  assert.deepEqual(game.tables[0].result, { caught: false, melts: 1, melterWins: false });
});

test('a tied vote catches nobody', () => {
  const { game, playRounds, voteAll, runUntil } = newGame(6);
  game.start();
  playRounds(2);
  voteAll((table, seat) => {
    const neighbour = (table.melter + 1) % 6;
    if (seat === table.melter) return neighbour;
    return seat === neighbour ? table.melter : null;
  });
  runUntil('verdict');
  const [table] = game.tables;
  assert.equal(table.accused, -1);
  assert.equal(table.result.melterWins, true);
  assert.equal(game.viewFor(table.seats[0]).tied, true);
});

test('MELT is refused for a Chocolatier, who can still press COOL', () => {
  const { game, runUntil } = newGame(6);
  game.start();
  runUntil('choose', 0);
  const [table] = game.tables;
  const [crew] = table.crews;
  const chocolatier = table.seats[crew.find((seat) => seat !== table.melter)];
  const onlooker = table.seats.find((_, seat) => !crew.includes(seat));

  assert.equal(game.press(chocolatier, 'melt'), 'no');
  assert.equal(game.viewFor(chocolatier).pressed, false);
  assert.equal(game.press(chocolatier, 'cool'), 'ok');
  assert.equal(game.press(chocolatier, 'cool'), null);
  assert.equal(game.press(onlooker, 'cool'), null);

  runUntil('reveal', 0);
  assert.equal(table.rounds[0].melted, false, 'silence counts as COOL');
});

test('nobody can vote for themselves or outside the table', () => {
  const { game, runUntil } = newGame(5);
  game.start();
  runUntil('vote');
  const [voter] = game.tables[0].seats;
  assert.equal(game.vote(voter, 0), false);
  assert.equal(game.vote(voter, 5), false);
  assert.equal(game.vote(voter, 1), true);
});

test('no view gives away a Melter or a choice before the verdict', () => {
  const { game, people, runUntil } = newGame(14);
  game.start();

  function checkViews() {
    assert.doesNotMatch(JSON.stringify(game.hostView()), /melter|who|caught|press|votes|crew|token/i);
    for (const table of game.tables) {
      for (const person of table.seats) {
        const view = game.viewFor(person);
        const json = JSON.stringify(view);
        if (view.phase === 'role') assert.equal(view.melter, table.seats[table.melter] === person);
        else assert.ok(!('melter' in view));
        assert.ok(!('who' in view) && !('caught' in view));
        assert.doesNotMatch(json, /"(melt|cool)"/);
        for (const other of people) assert.ok(!json.includes(other.token));
      }
    }
  }

  /** Apart from their own name, seat and whether they pressed, everyone at a table is told the same. */
  function checkEveryoneToldTheSame() {
    for (const table of game.tables) {
      const news = table.seats.map((person) => {
        const { name, seat, pressed, ...shared } = game.viewFor(person);
        return JSON.stringify(shared);
      });
      assert.equal(new Set(news).size, 1);
    }
  }

  checkViews();
  runUntil('role');
  checkViews();
  for (let round = 0; round < 4; round++) {
    runUntil('choose', round);
    checkViews();
    for (const table of game.tables) game.press(table.seats[table.melter], 'melt');
    checkViews();
    checkEveryoneToldTheSame();
    runUntil('reveal', round);
    checkViews();
  }
  for (const phase of ['argue', 'vote', 'suspense']) {
    runUntil(phase);
    checkViews();
  }
});

test('the chip picks the Melters and sets the moment of the verdict', () => {
  const { game, questions, run, runUntil, playRounds, voteAll } = newGame(13, { chip: true });
  game.start();
  const [pick] = questions;
  assert.deepEqual(pick, { c: 'pick', id: pick.id, tables: [7, 6] });
  assert.equal(game.fromChip({ e: 'pick', id: pick.id + 9, seats: [1, 1] }), false);
  assert.equal(game.fromChip({ e: 'pick', id: pick.id, seats: [3, 0] }), true);
  assert.deepEqual([game.tables[0].melter, game.tables[1].melter], [3, 0]);

  playRounds(2);
  voteAll(accuseMelter);
  runUntil('suspense');
  const verdict = questions.at(-1);
  assert.deepEqual(verdict, { c: 'verdict', id: verdict.id, accused: [3, 0] });
  run(4000);
  assert.equal(game.phase, 'suspense');
  game.fromChip({ e: 'verdict', id: verdict.id, guilty: [true, true] });
  assert.equal(game.phase, 'verdict');
});

test('a silent chip is not waited for', () => {
  const { game, run, runUntil } = newGame(6, { chip: true });
  game.start();
  run(1600);
  assert.ok(game.tables[0].melter >= 0);
  runUntil('suspense');
  run(5900);
  assert.equal(game.phase, 'suspense');
  run(200);
  assert.equal(game.phase, 'verdict');
});

test('nonsense from the chip changes nothing', () => {
  const { game, questions, runUntil, playRounds, voteAll } = newGame(6, { chip: true });
  game.start();
  game.fromChip({ e: 'pick', id: questions[0].id, seats: [6] });
  assert.ok(game.tables[0].melter < 6);
  playRounds(2);
  voteAll(accuseMelter);
  runUntil('suspense');
  game.fromChip({ e: 'verdict', id: questions.at(-1).id, guilty: [false] });
  assert.equal(game.tables[0].result.caught, true);
});

test('a dropped player comes back to the same seat', () => {
  const { game, run, runUntil } = newGame(6);
  game.start();
  runUntil('choose', 0);
  const person = game.tables[0].seats[2];
  game.goAway(person);
  run(60000);
  assert.equal(game.comeBack(person.token), person);
  assert.equal(person.seat, 2);
  assert.equal(game.comeBack('nope'), null);
});

test('latecomers wait for the next game, which leavers are not part of', () => {
  const { game, runUntil } = newGame(6);
  game.start();
  const latecomer = game.join('Late');
  const [leaver] = game.tables[0].seats;
  game.goAway(leaver);
  runUntil('verdict');
  assert.equal(game.viewFor(latecomer).phase, 'late');
  game.again();
  assert.equal(game.viewFor(latecomer).phase, 'lobby');
  assert.equal(game.comeBack(leaver.token), null);
  assert.equal(game.online().length, 6);
});

test('a game needs five players and cannot be started twice', () => {
  const { game } = newGame(4);
  assert.equal(game.start(), false);
  game.join('Fifth');
  assert.equal(game.start(), true);
  assert.equal(game.start(), false);
});
