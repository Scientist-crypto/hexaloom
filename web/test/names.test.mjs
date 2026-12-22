import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_NAME, NAMES, cleanName, uniqueName } from '../names.mjs';

test('names are trimmed, capped and kept to one line', () => {
  assert.equal(cleanName('  <b>Al\u202e\n\u0000 x</b> '), '<b>Al x</b>');
  assert.equal(cleanName('a'.repeat(500)).length, MAX_NAME);
});

test('names with nothing to see are refused', () => {
  for (const nothing of ['', '   ', '\u200b\u200b', '\u200d', null, {}]) assert.equal(cleanName(nothing), '');
});

test('a family emoji counts as one character, up to a limit', () => {
  const name = cleanName('👩‍👩‍👧'.repeat(30));
  assert.ok([...new Intl.Segmenter().segment(name)].length <= MAX_NAME);
  assert.ok([...name].length <= 80);
});

test('a taken name gets a number, whatever its case, and stays short enough', () => {
  assert.equal(uniqueName('Sam', []), 'Sam');
  assert.equal(uniqueName('sam', ['Sam', 'Sam 2']), 'sam 3');
  assert.equal(uniqueName('ABCDEFGHIJKLMN', ['ABCDEFGHIJKLMN']), 'ABCDEFGHIJKL 2');
});

test('every suggested name fits', () => {
  for (const name of NAMES) assert.equal(cleanName(name), name);
});
