// One message for every screen a phone can show, for /sheet and /screen/<name>.
const names = ['Soggy Wafer', 'Ana', 'Uncle Nougat', 'Big Praline', 'Bo', 'Sticky Kevin'];
const fullTable = [...names, 'Nervous Fudge', 'MMMMMMMMMMMMMM'];
const rounds = [
  { crew: [1, 2, 4], melted: false },
  { crew: [0, 3, 5], melted: true },
  { crew: [0, 1, 5], melted: false },
  { crew: [2, 3, 4], melted: true },
];
const view = { t: 'view', name: names[0], names, seat: 0, table: 3, tables: 4, left: 27000 };
const choose = { ...view, phase: 'choose', round: 1, rounds: [], crew: [0, 3, 5], pressed: false, left: 9000 };
const vote = { ...view, phase: 'vote', rounds, left: 12000 };
const verdict = { ...view, phase: 'verdict', rounds, who: 3, melts: 2, left: 0 };

export const SCREENS = {
  join: { t: 'join', suggest: 'Soggy Wafer' },
  lobby: { ...view, phase: 'lobby', count: 11 },
  late: { ...view, phase: 'late' },
  seat: { ...view, phase: 'seat' },
  'role hidden': { ...view, phase: 'role', melter: true },
  'role melter': { ...view, phase: 'role', melter: true, peek: true },
  'role other': { ...view, phase: 'role', melter: false, peek: true },
  watch: { ...choose, crew: [1, 2, 4] },
  press: choose,
  pressed: { ...choose, pressed: true },
  solid: { ...view, phase: 'reveal', round: 0, rounds: rounds.slice(0, 1) },
  melted: { ...view, phase: 'reveal', round: 1, rounds: rounds.slice(0, 2) },
  argue: { ...view, phase: 'argue', rounds },
  vote: { ...vote, vote: 2 },
  'vote of 8': { ...vote, names: fullTable, vote: null },
  suspense: { ...view, phase: 'suspense', rounds, accused: 4 },
  'got away': { ...verdict, accused: 4, melterWins: true },
  caught: { ...verdict, accused: 3, caught: true, melterWins: false },
};
