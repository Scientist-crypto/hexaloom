import { INK, drawTitle, tearEdge } from './print.js';
import { element } from './dom.js';
import { qrCode, tableList } from './host-parts.js';
import { makeBar } from './bar.js';
import { makeChip } from './serial.js';
import { connect } from './connection.js';
import { makeCountdown } from './countdown.js';

const byId = (id) => document.getElementById(id);
const stage = byId('stage');
const side = byId('side');
const nextButton = byId('go');
const rulesButton = byId('how');
const MIN_PLAYERS = 5;
const DOUBLE_PRESS = 800;

const bar = makeBar(byId('choc'));
const countdown = makeCountdown();
tearEdge(stage);

/* The host key arrives after the # so it never reaches a server log */

let key = location.hash.slice(1) || rememberedKey();
if (location.hash) history.replaceState(null, '', '/host');

function rememberedKey() {
  try {
    return sessionStorage.getItem('host') || '';
  } catch {
    return '';
  }
}

function rememberKey() {
  try {
    sessionStorage.setItem('host', key);
  } catch {
    // it will be asked for again after a refresh
  }
}

function askForKey(wrong = false) {
  byId('lock').hidden = false;
  byId('board').hidden = true;
  byId('wrong').textContent = wrong ? 'That’s not it.' : '';
  byId('key').focus();
}

byId('lock').onsubmit = (event) => {
  event.preventDefault();
  key = byId('key').value.trim();
  connection.send({ t: 'host', key });
};

/* The chip */

let chipConnected = false;
const chip = makeChip({
  onLine: (line) => {
    if (line.e === 'button') pressedOnBoard();
    else connection.send({ t: 'line', line });
  },
  onState: (connected) => {
    chipConnected = connected;
    connection.send({ t: 'chip', on: connected });
    showChip();
  },
});

function showChip() {
  byId('chip').textContent = chipConnected ? 'Chip connected. It decides.' : 'No chip, so the laptop decides.';
  byId('link').hidden = chipConnected || !chip.supported;
}
byId('link').onclick = () => chip.choose();
showChip();

/** BOOT on the board does whatever the big button would do. A double press counts once. */
let lastPress = -Infinity;
function pressedOnBoard() {
  if (performance.now() - lastPress < DOUBLE_PRESS) return;
  lastPress = performance.now();
  if (!byId('board').hidden && !nextButton.hidden) nextButton.click();
}

/* The left side is the show */

function setStage(ink, ...content) {
  stage.className = ink ? `on-${ink}` : 'torn';
  stage.replaceChildren(...content);
}

function announce(ink, text) {
  setStage(ink, element('h1', {}, text), element('div.clock', { id: 'time' }));
}

function hangBar() {
  bar.hang(() => {
    const cell = innerHeight * 0.152;
    return { cell, x: (innerWidth * 0.625 - cell * 4) * 0.72, y: cell * -2.9 };
  });
}

function showPoster() {
  const poster = element('canvas');
  setStage(null, poster);
  document.fonts.load('40px "Wrapper Block"', 'WHO').then(() => {
    if (poster.isConnected) drawTitle(poster, INK.pink);
  });
}

function showRules() {
  setStage(
    'mint',
    element('h1', {}, 'How it works'),
    element(
      'ol.explain',
      {},
      element('li', {}, 'Your phone tells you if you’re the Melter. Show no one.'),
      element('li', {}, 'Each round a few of you get the chocolate. Press COOL or MELT. Only the Melter can melt it.'),
      element('li', {}, 'You’ll see if it melted, but not who did it.'),
      element('li', {}, 'After four rounds, argue. Then vote.'),
      element('li', {}, 'Catch the Melter and you win.'),
    ),
  );
}

function showVerdict(tables, afterSuspense) {
  const melted = tables.filter((table) => table.melterWins).length;
  let text = melted ? 'It melted.' : 'Still solid.';
  if (tables.length > 1) text = melted ? `${melted} of ${tables.length} melted.` : 'All solid.';
  setStage(melted * 2 >= tables.length ? 'tomato' : 'mint', element('div.under.later', {}, element('h1', {}, text)));

  if (!afterSuspense) bar.set(0.2);
  hangBar();
  bar.meltTo(melted ? 0.4 + (0.6 * melted) / tables.length : 0, 2);
  if (!melted) setTimeout(bar.shine, 1900);
}

function showStage(view, previous) {
  if (view.phase !== 'suspense' && view.phase !== 'verdict') bar.hang(null);
  switch (view.phase) {
    case 'lobby':
      return explaining ? showRules() : showPoster();
    case 'seat':
      return announce('tomato', view.tables.length > 1 ? 'Find your table.' : 'Sit together.');
    case 'role':
      return announce('tomato', 'Look at your phone. Show no one.');
    case 'choose':
      return announce('pink', `Round ${view.round + 1}`);
    case 'reveal':
      return announce('pink', 'Did it melt?');
    case 'argue':
      return announce('choc', 'Who is it?');
    case 'vote':
      return announce('pink', 'Vote.');
    case 'suspense':
      setStage('pink');
      hangBar();
      bar.set(0.2);
      return bar.tremble();
    case 'verdict':
      return showVerdict(view.tables, previous?.phase === 'suspense');
  }
}

/* The right side is the facts */

let welcome = null; // the join address and its QR code

function showLobbyFacts(view) {
  side.replaceChildren(
    qrCode(welcome.qr),
    element('p.addr', {}, welcome.url.replace(/^http:\/\//, '')),
    element('p.people', {}, view.names.reverse().join(', ')), // newest first, since a long list is cut off
    element('p.count', {}, view.count ? `${view.count} in` : 'Scan to play'),
  );
}

function showTableFacts(view) {
  const people = view.waiting === 1 ? '1 person' : `${view.waiting} people`;
  side.replaceChildren(tableList(view));
  if (view.waiting) side.append(element('p.people', {}, `${people} waiting for the next game`));
}

/* The rules stay up for as long as the host is talking. The game waits. */

let explaining = false;
let explained = false; // once is enough, so later games go straight to Start

function explain(on) {
  explaining = on;
  explained = true;
  showStage(current, current);
  showControls(current);
}
rulesButton.onclick = () => explain(!explaining);

function nextStep(view) {
  if (view.phase === 'seat') return { action: 'skip', label: 'All sat down' };
  if (view.phase === 'argue') return { action: 'skip', label: 'Vote now' };
  if (view.phase === 'verdict') return { action: 'again', label: 'Play again' };
  if (view.phase !== 'lobby') return { label: '' };
  if (view.count >= MIN_PLAYERS && !explained) return { action: 'explain', label: 'How it works' };
  if (view.count >= MIN_PLAYERS) return { action: 'start', label: 'Start' };
  return { label: view.count ? `${MIN_PLAYERS - view.count} more to start` : 'Needs five players' };
}

function showControls(view) {
  const { action, label } = nextStep(view);
  nextButton.hidden = !label;
  nextButton.disabled = !action;
  nextButton.textContent = label;
  nextButton.onclick = () => (action === 'explain' ? explain(true) : connection.send({ t: action }));
  rulesButton.hidden = view.phase !== 'lobby' || action === 'explain';
  rulesButton.textContent = explaining ? 'Hide the rules' : 'Show the rules';
}

let current = null;
let signature = '';

function show(view) {
  const previous = current;
  current = view;
  if (view.phase !== 'lobby') explaining = false;
  countdown.set(view.left);
  const next = JSON.stringify({ ...view, left: 0 });
  if (next !== signature) {
    signature = next;
    const isNewPhase = previous?.phase !== view.phase || previous.round !== view.round;
    if (isNewPhase) showStage(view, previous);
    if (view.phase === 'lobby') showLobbyFacts(view);
    else showTableFacts(view);
    side.classList.toggle('later', view.phase === 'verdict'); // the names wait for the chocolate
    showControls(view);
  }
  countdown.update();
}

addEventListener('resize', () => {
  const poster = stage.querySelector('canvas');
  if (poster) drawTitle(poster, INK.pink);
});

/* Talking to the server */

function open(message) {
  welcome = message;
  current = null;
  signature = '';
  rememberKey();
  byId('lock').hidden = true;
  byId('board').hidden = false;
  connection.send({ t: 'chip', on: chipConnected });
  const box = byId('dev');
  if (message.dev && !box.firstChild)
    import('/dev.js').then((dev) => dev.default({ box, send: connection.send, chip }));
}

const connection = connect({
  onOpen: () => {
    if (key) connection.send({ t: 'host', key });
    else askForKey();
  },
  onMessage: (message) => {
    byId('lost').hidden = true;
    if (message.t === 'bad-key') askForKey(true);
    if (message.t === 'welcome') open(message);
    if (message.t === 'host') show(message);
    if (message.t === 'serial') chip.write(message.line);
  },
  onLost: () => {
    byId('lost').hidden = false;
  },
});
connection.start();
