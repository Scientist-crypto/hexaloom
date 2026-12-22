import crypto from 'node:crypto';

export const ROUNDS = 4;
export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 160; // 20 tables of 8

export const secureRandom = () => crypto.randomInt(2 ** 32) / 2 ** 32;

export function shuffle(list, random) {
  const shuffled = [...list];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/** Table sizes for a crowd: 5 to 8 each, about 6 where there is a choice. Nine can't be split that way, so nine share one table. */
export function splitTables(players) {
  if (players < MIN_PLAYERS) return [];
  const fewest = Math.ceil(players / 8);
  const most = Math.min(20, Math.floor(players / 5));
  const count = Math.min(most, Math.max(fewest, Math.round(players / 6.4)));
  return Array.from({ length: count }, (_, i) => Math.floor(players / count) + (i < players % count ? 1 : 0));
}

export function crewSize(players) {
  if (players <= 6) return 3;
  return players <= 8 ? 4 : 5;
}

/** One crew per round, with everybody picked at least twice. */
export function pickCrews(players, random = secureRandom) {
  const size = crewSize(players);
  const places = Array(ROUNDS).fill(size);
  const crews = places.map(() => []);
  const pickedThreeTimes = ROUNDS * size - 2 * players;

  shuffle(Array(players).keys(), random).forEach((seat, i) => {
    const emptiestFirst = shuffle(places.keys(), random).sort((a, b) => places[b] - places[a]);
    for (const round of emptiestFirst.slice(0, i < pickedThreeTimes ? 3 : 2)) {
      crews[round].push(seat);
      places[round]--;
    }
  });
  return shuffle(crews, random).map((crew) => crew.sort((a, b) => a - b));
}

/** The seat with the most votes, or -1 for a tie or no votes. */
export function countVotes(votes, players) {
  const tally = Array(players).fill(0);
  for (const seat of votes) if (Number.isInteger(seat) && seat >= 0 && seat < players) tally[seat]++;
  const top = Math.max(...tally);
  const tied = tally.filter((count) => count === top).length > 1;
  return top === 0 || tied ? -1 : tally.indexOf(top);
}

export function decide(accused, melter, melts) {
  const caught = accused === melter;
  return { caught, melts, melterWins: !caught && melts >= 2 };
}
