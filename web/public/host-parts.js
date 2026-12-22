import { element, svgElement } from './dom.js';
import { INK } from './print.js';

/** Draws the rows of 1s and 0s the server made. */
export function qrCode(rows) {
  const size = rows.length;
  const bars = rows.flatMap((row, y) =>
    [...row.matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`),
  );
  return svgElement(
    'svg',
    {
      id: 'qr',
      viewBox: `-.5 -.5 ${size + 1} ${size + 1}`,
      'shape-rendering': 'crispEdges',
      role: 'img',
      'aria-label': 'QR code for the join address',
    },
    svgElement('path', { fill: INK.choc, d: bars.join('') }),
  );
}

const SOLID = 'M1 1h18v18H1zM5 5v10h10V5z';
const MELTED =
  'M1 1h18v13.5a2 2 0 0 1-4 0v-1.5a1.3 1.3 0 0 0-2.6 0v5a2.2 2.2 0 0 1-4.4 0v-4a1.3 1.3 0 0 0-2.6 0v2a2.2 2.2 0 0 1-4.4 0z';

function roundMark(melted) {
  return svgElement(
    'svg',
    { class: 'mark', viewBox: '0 0 20 20', role: 'img', 'aria-label': melted ? 'melted' : 'solid' },
    svgElement('path', { d: melted ? MELTED : SOLID, fill: melted ? INK.tomato : INK.choc, 'fill-rule': 'evenodd' }),
  );
}

function outcome(table) {
  if (table.melterWins) return `${table.melter} got away`;
  return table.caught ? `${table.melter} got caught` : `${table.melter} fell short`;
}

/** One line per table: how many sit there, then how their rounds went, then how it ended. */
export function tableList({ phase, tables }) {
  const list = element('table.tables');
  list.classList.toggle('many', tables.length > 6);
  list.classList.toggle('fresh', phase === 'reveal');
  list.classList.toggle('end', phase === 'verdict');
  for (const table of tables) {
    let progress = table.melts.map(roundMark);
    if (phase === 'seat') progress = `${table.size} players`;
    if (phase === 'verdict') progress = outcome(table);
    list.append(element('tr', {}, element('td', {}, `Table ${table.number}`), element('td', {}, progress)));
  }
  return list;
}
