import { element, sentence } from './dom.js';
import { INK, drawPods, drawTitle, drawWord, tearEdge } from './print.js';

const COUNT = ['No', 'One', 'Two', 'Three', 'Four'];

const heading = (text) => element('h1', {}, text);
const line = (text) => element('p.gap', {}, text);
const drawing = () => element('canvas', { ariaHidden: 'true' });
const bigClock = () => element('div.clock', { id: 'time', ariaHidden: 'true' });
const smallClock = () => element('span', { id: 'time', ariaHidden: 'true' });
const tablemates = (view) => sentence(view.names.filter((_, seat) => seat !== view.seat));
const namesOf = (view, seats) => sentence(seats.map((seat) => view.names[seat]));

let typedName = ''; // survives a reconnect while someone is still typing

function join(view, { send, whenShown }) {
  const poster = drawing();
  const top = element('div.torn', {}, element('h1.unseen', {}, 'Who melted it?'), poster);
  const name = element('input', {
    id: 'name',
    maxLength: 14,
    value: typedName || view.suggest,
    autocomplete: 'off',
    spellcheck: false,
    enterKeyHint: 'go',
    oninput: () => {
      typedName = name.value;
    },
    onfocus: () => name.select(),
    onkeydown: (event) => {
      if (event.key === 'Enter') submit();
    },
  });
  const submit = () => send({ t: 'join', name: name.value });
  const another = () => {
    typedName = '';
    send({ t: 'another' });
  };
  tearEdge(top);
  whenShown(() => drawTitle(poster, INK.pink));
  return {
    ink: 'pink',
    content: [
      top,
      element('label.s', { htmlFor: 'name' }, 'Your name'),
      name,
      element('button.other.s', { type: 'button', onclick: another }, 'Give me another'),
      element('button.big', { type: 'button', onclick: submit }, 'I’m in'),
    ],
  };
}

function lobby(view) {
  const alone = view.count === 1;
  return {
    ink: 'pink',
    content: [
      element('div.ticket', {}, element('p.s', {}, 'You’re in'), heading(view.name)),
      element(
        'ol.rules',
        {},
        element('li', {}, 'One of you is secretly melting the chocolate.'),
        element('li', {}, 'Each round a few of you hold it. Press COOL or MELT, and tell no one.'),
        element('li', {}, 'Two melted rounds and it’s gone. Work out who.'),
      ),
      element('p.push', {}, alone ? 'Just you so far.' : 'In so far:'),
      !alone && element('div.clock', {}, String(view.count)),
    ],
  };
}

function late(view) {
  return {
    ink: 'mint',
    content: [
      element(
        'div.under',
        {},
        heading('They’ve started.'),
        line(`You’re in the next one, ${view.name}. Go and watch.`),
      ),
    ],
  };
}

function seat(view) {
  if (view.tables === 1) {
    return {
      ink: 'tomato',
      content: [element('div.under', {}, heading('Sit together.'), line(`You’re playing with ${tablemates(view)}.`))],
    };
  }
  return {
    ink: 'tomato',
    content: [
      element('div.num', { ariaHidden: 'true' }, String(view.table)),
      element('h1.push', {}, `Go to table ${view.table}`),
      line(`Sit with ${tablemates(view)}.`),
    ],
  };
}

function role(view, { whenShown }) {
  const wrapper = drawing();
  const secret = element(
    'span',
    { ariaHidden: 'true' },
    element('span.l', {}, view.melter ? 'You’re the Melter' : 'You’re a Chocolatier'),
    element(
      'span.then',
      {},
      view.melter ? 'Melt two rounds. Don’t get caught.' : 'Someone here is the Melter. Catch them.',
    ),
  );
  const peel = (open) => {
    button.classList.toggle('up', open);
    secret.ariaHidden = String(!open);
  };
  const cover = () => peel(false);
  const button = element(
    'button.wrap',
    {
      type: 'button',
      ariaLabel: 'Hold to see who you are',
      onpointerdown: () => peel(true),
      onpointerup: cover,
      onpointerleave: cover,
      onpointercancel: cover,
      onblur: cover,
      onkeyup: cover,
      onkeydown: (event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        peel(true);
      },
      oncontextmenu: (event) => event.preventDefault(),
    },
    secret,
    wrapper,
    element('b', {}, 'Hold to look'),
  );
  whenShown(() => drawPods(wrapper, 4, [INK.tomato, INK.pink, INK.choc]));
  return { ink: 'pink', content: [heading('Don’t let anyone see.'), button] };
}

function choose(view, { send, whenShown }) {
  if (!view.crew.includes(view.seat)) {
    return {
      ink: 'pink',
      layout: 'watch',
      content: [
        element('p', {}, `Round ${view.round + 1}. They’ve got it:`),
        element(
          'ul.names',
          {},
          view.crew.map((member) => element('li', {}, view.names[member])),
        ),
        line('Watch their faces.'),
        bigClock(),
      ],
    };
  }
  if (view.pressed) return { ink: 'pink', layout: 'watch', content: [heading('Done. Look innocent.'), bigClock()] };

  const cool = drawing();
  const melt = drawing();
  whenShown(() => {
    drawWord(cool, 'COOL', INK.choc);
    drawWord(melt, 'MELT', INK.choc);
  });
  const button = (kind, label, word) =>
    element(
      `button.${kind}`,
      { type: 'button', ariaLabel: label, onclick: () => send({ t: 'press', choice: kind }) },
      word,
    );
  return {
    ink: 'mint',
    content: [
      button('cool', 'COOL', cool),
      element('div.band', {}, element('p', { id: 'say' }, 'You’ve got the chocolate.'), smallClock()),
      button('melt', 'MELT', melt),
    ],
  };
}

function reveal(view) {
  const { crew, melted } = view.rounds.at(-1);
  const melts = view.rounds.filter((round) => round.melted).length;
  const score = melts ? `${COUNT[melts]} melted ${melts === 1 ? 'round' : 'rounds'} so far.` : 'Nothing melted yet.';
  return {
    ink: 'pink',
    content: [
      element(
        'div.under.soon',
        {},
        heading(melted ? 'It melted.' : 'Still solid.'),
        line(`${namesOf(view, crew)} had it.`),
        element('p.gap.s', {}, score),
      ),
    ],
  };
}

function argue(view) {
  const rows = view.rounds.map(({ crew, melted }, i) =>
    element(
      melted ? 'tr.hot' : 'tr',
      {},
      element('td', {}, String(i + 1)),
      element('td', {}, namesOf(view, crew)),
      element('td', {}, melted ? 'melted' : 'solid'),
    ),
  );
  return {
    ink: 'choc',
    content: [heading('Who is it?'), element('table', {}, rows), element('div.rest', {}, bigClock())],
  };
}

function vote(view, { send }) {
  const buttons = view.names.map(
    (name, suspect) =>
      suspect !== view.seat &&
      element(
        'button',
        {
          type: 'button',
          ariaPressed: String(view.vote === suspect),
          onclick: () => send({ t: 'vote', seat: suspect }),
        },
        name,
      ),
  );
  return {
    ink: 'pink',
    content: [element('header', {}, heading('Vote.'), smallClock()), element('div.list', {}, buttons)],
  };
}

function suspense(view) {
  if (view.accused < 0) {
    return { ink: 'pink', content: [element('div.under', {}, heading('Nobody’s out.'), line('You couldn’t agree.'))] };
  }
  const accused = view.accused === view.seat ? 'you' : view.names[view.accused];
  return { ink: 'pink', content: [element('div.under', {}, element('p', {}, 'Was it'), heading(`${accused}?`))] };
}

function explainVerdict(view) {
  const me = view.who === view.seat;
  const melter = view.names[view.who];
  if (view.caught) return me ? 'They caught you.' : `It was ${melter}. You caught them.`;
  if (!view.melterWins) {
    return `${me ? 'You were the Melter' : `It was ${melter}`}, but ${view.melts ? 'only one round' : 'nothing'} melted.`;
  }
  if (me) return 'You got away with it.';
  if (view.tied) return `The vote was tied. It was ${melter}.`;
  if (view.accused < 0) return `Nobody voted. It was ${melter}.`;
  return `It was ${melter}, not ${view.accused === view.seat ? 'you' : view.names[view.accused]}.`;
}

function verdict(view) {
  const won = (view.who === view.seat) === view.melterWins;
  return {
    ink: view.melterWins ? 'tomato' : 'mint',
    content: [element('div.under.later', {}, heading(won ? 'You win.' : 'You lose.'), line(explainVerdict(view)))],
  };
}

function moved() {
  return {
    ink: 'mint',
    content: [
      heading('You’re playing in another tab.'),
      element('button.big.push', { type: 'button', onclick: () => location.reload() }, 'Play here'),
    ],
  };
}

function full() {
  return { ink: 'mint', content: [heading('It’s full.'), line('Try again next game.')] };
}

/** Each returns the background ink, what to put on it, and a layout class if it isn't the phase's own name. */
export const SCREENS = { join, lobby, late, seat, role, choose, reveal, argue, vote, suspense, verdict, moved, full };
