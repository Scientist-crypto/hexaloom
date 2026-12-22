export function addBots(game, count) {
  for (let i = 0; i < Math.min(80, count); i++) game.join('', true);
}

const plans = new WeakMap(); // bot -> the step it is thinking about, and when it will act

export function playBots(game) {
  const step = game.phase + game.round;
  for (const table of game.tables) {
    for (const bot of table.seats.filter((person) => person.bot)) {
      if (plans.get(bot)?.step !== step) plans.set(bot, { step, at: game.now + 1200 + Math.random() * 6000 });
      if (game.now < plans.get(bot).at) continue;
      if (game.phase === 'choose') game.press(bot, bot.seat === table.melter && Math.random() < 0.75 ? 'melt' : 'cool');
      if (game.phase === 'vote' && table.votes[bot.seat] === null) game.vote(bot, pickSuspect(table, bot));
    }
  }
}

function pickSuspect(table, bot) {
  if (bot.seat !== table.melter && Math.random() < 0.3) return table.melter;
  const others = [...table.seats.keys()].filter((seat) => seat !== bot.seat);
  return others[Math.floor(Math.random() * others.length)];
}
