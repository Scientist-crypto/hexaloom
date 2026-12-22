import { INK } from './print.js';
import { SCREENS } from './screens.js';
import { makeBar } from './bar.js';
import { connect } from './connection.js';
import { makeCountdown } from './countdown.js';

const screen = document.getElementById('screen');
const lost = document.getElementById('lost');
const bar = makeBar(document.getElementById('choc'));
const countdown = makeCountdown();
const fontReady = document.fonts.load('40px "Wrapper Block"', 'WHO').catch(() => {});

/* Showing a screen */

let current = null;
let signature = '';
let drawings = []; // canvases can only be drawn once they are on the page and the font is in

function show(view) {
  const previous = current;
  current = view;
  countdown.set(view.left);
  const next = JSON.stringify({ ...view, left: 0 });
  if (next !== signature) {
    signature = next;
    const samePhase = previous?.phase === view.phase && previous.round === view.round;
    if (samePhase && view.phase === 'vote') markVote(view);
    else replaceScreen(view, previous, samePhase);
  }
  countdown.update();
}

function markVote(view) {
  const suspects = [...view.names.keys()].filter((seat) => seat !== view.seat);
  screen.querySelectorAll('.list button').forEach((button, i) => {
    button.ariaPressed = String(view.vote === suspects[i]);
  });
}

function replaceScreen(view, previous, samePhase) {
  drawings = [];
  const tools = { send: connection.send, whenShown: (draw) => drawings.push(draw) };
  const { ink, layout = view.phase, content } = SCREENS[view.phase](view, tools);
  screen.className = `on-${ink} ${layout}`;
  screen.replaceChildren(...content.filter(Boolean));
  document.querySelector('meta[name=theme-color]').content = INK[ink];

  const shown = signature;
  fontReady.then(() => {
    if (shown === signature) redraw();
  });
  moveChocolate(view, previous, samePhase);
  if (!samePhase) buzz(view);
}

function redraw() {
  for (const draw of drawings) draw();
}
addEventListener('resize', redraw);

function buzz(view) {
  if (view.phase === 'verdict') navigator.vibrate?.([60, 40, 160]);
  if (view.phase === 'choose' && view.crew.includes(view.seat)) navigator.vibrate?.(60);
}

/* The bar of chocolate */

const MELT = [0, 0.64, 0.78, 0.88, 0.94]; // how far gone it looks after 0 to 4 melted rounds
let nextMove = 0;

/** Hangs the bar from the top edge, a little wider than the phone. A full melt needs room for drips above the words. */
function hangBar(rows, { roomForDrips = false } = {}) {
  bar.hang(() => {
    const cell = Math.min((innerWidth * 1.06) / 4, innerHeight * 0.2);
    const most = roomForDrips ? (innerHeight - 272) / cell - 1.65 : (innerHeight * 0.47) / cell;
    return { cell, x: (innerWidth - cell * 4) / 2, y: (Math.min(rows, most) - 6) * cell };
  });
}

function moveChocolate(view, previous, samePhase) {
  clearTimeout(nextMove);
  const melts = (view.rounds || []).filter((round) => round.melted).length;
  const rows = innerHeight < 620 ? 3.1 : 3.6;

  switch (view.phase) {
    case 'late':
      bar.set(0);
      hangBar(rows);
      break;
    case 'seat':
      if (view.tables > 1) return bar.hang(null);
      bar.set(0);
      hangBar(rows);
      break;
    case 'reveal': {
      if (samePhase) return;
      const melted = view.rounds.at(-1).melted;
      bar.set(MELT[melted ? melts - 1 : melts]);
      hangBar(rows);
      nextMove = setTimeout(() => (melted ? bar.meltTo(MELT[melts], 1.6) : bar.shine()), 900);
      break;
    }
    case 'suspense':
      bar.set(MELT[melts] * 0.55);
      hangBar(rows + 0.3, { roomForDrips: true });
      bar.tremble();
      break;
    case 'verdict':
      if (samePhase) return;
      if (previous?.phase !== 'suspense') bar.set(MELT[melts] * 0.55);
      hangBar(rows + 0.3, { roomForDrips: true });
      bar.meltTo(view.melterWins ? 1 : 0, view.melterWins ? 2.2 : 1.2);
      if (!view.melterWins) nextMove = setTimeout(bar.shine, 1200);
      break;
    default:
      bar.hang(null);
  }
}

/* Talking to the server */

// ?p=2 keeps a second seat in the same browser, for trying the game alone
const seatKey = `melt${new URLSearchParams(location.search).get('p') || ''}`;
let token = '';
try {
  token = localStorage.getItem(seatKey) || '';
} catch {
  // private browsing: the seat lasts as long as the page
}

function keepSeat(newToken) {
  token = newToken;
  try {
    localStorage.setItem(seatKey, token);
  } catch {
    // as above
  }
}

function receive(message) {
  lost.hidden = true;
  switch (message.t) {
    case 'view':
      return show(message);
    case 'you':
      return keepSeat(message.token);
    case 'join':
      return show({ phase: 'join', suggest: message.suggest });
    case 'suggest': {
      const name = document.getElementById('name');
      if (name) name.value = message.name;
      return;
    }
    case 'no': {
      const say = document.getElementById('say');
      if (say) say.textContent = 'Only the Melter can. Press COOL.';
      return;
    }
    case 'full':
      return show({ phase: 'full' });
    case 'moved':
      connection.stop();
      return show({ phase: 'moved' });
  }
}

const connection = connect({
  onOpen: () => connection.send({ t: 'hi', token }),
  onMessage: receive,
  onLost: (attempts) => {
    if (current || attempts > 2) lost.hidden = false;
  },
});
connection.start();
