import test from 'node:test';
import assert from 'node:assert/strict';
import { countVotes, crewSize, decide, pickCrews, splitTables } from '../rules.mjs';

test('every crowd of 5 to 160 is split evenly into tables of 5 to 8, except nine', () => {
  for (let players = 5; players <= 160; players++) {
    const sizes = splitTables(players);
    const total = sizes.reduce((sum, size) => sum + size, 0);
    assert.equal(total, players);
    assert.ok(sizes.length <= 20);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
    if (players !== 9) assert.ok(Math.min(...sizes) >= 5 && Math.max(...sizes) <= 8, `${players}: ${sizes}`);
  }
  assert.deepEqual(splitTables(9), [9]);
  assert.deepEqual(splitTables(4), []);
});

test('crews are the right size, with nobody twice in one crew and everybody in at least two', () => {
  assert.deepEqual([5, 6, 7, 8].map(crewSize), [3, 3, 4, 4]);
  for (const players of [5, 6, 7, 8, 9]) {
    for (let attempt = 0; attempt < 500; attempt++) {
      const crews = pickCrews(players);
      assert.equal(crews.length, 4);
      for (const crew of crews) assert.equal(new Set(crew).size, crewSize(players));
      for (let seat = 0; seat < players; seat++) {
        assert.ok(crews.filter((crew) => crew.includes(seat)).length >= 2);
      }
    }
  }
});

test('most votes wins; ties and silence catch nobody', () => {
  assert.equal(countVotes([1, 1, 2, null, 0], 5), 1);
  assert.equal(countVotes([1, 1, 2, 2, 0], 5), -1);
  assert.equal(countVotes([null, null], 5), -1);
  assert.equal(countVotes([99, -1, 'x', 3], 5), 3);
});

test('the Melter wins only by melting twice and not being caught', () => {
  assert.equal(decide(2, 2, 4).melterWins, false);
  assert.equal(decide(1, 2, 1).melterWins, false);
  assert.equal(decide(1, 2, 2).melterWins, true);
  assert.equal(decide(-1, 2, 2).melterWins, true);
});
