export const NAMES = [
  'Soggy Wafer',
  'Damp Biscuit',
  'Uncle Nougat',
  'Big Praline',
  'Nervous Fudge',
  'Sticky Kevin',
  'Half a Flake',
  'Lord Fudge',
  'Sad Raisin',
  'Auntie Ganache',
  'Loose Hazelnut',
  'Crumbs',
  'Bitter Steve',
  'Warm Pocket',
  'Mild Panic',
  'The Last Mint',
  'Cold Spoon',
  'Dr Caramel',
  'Lumpy Custard',
  'Broken Wafer',
  'Quiet Almond',
  'Sugar Debt',
  'Gary Cocoa',
  'Wet Teaspoon',
  'Old Marzipan',
  'Tiny Brownie',
  'Shifty Mint',
  'Burnt Toffee',
  'Captain Nib',
  'Moist Sponge',
  'Mr Wrapper',
  'Foil Hat',
  'Coffee Cream',
  'Nobody Special',
  'Slow Drip',
  'Double Dip',
  'Chewy Linda',
  'Fridge Light',
  'Pocket Lint',
  'Salted Dave',
  'Second Helping',
  'Greasy Thumb',
  'Stale Cone',
  'Flat Meringue',
  'Prune',
  'Hot Hands',
  'Just Peanuts',
  'Orange Cream',
  'Rogue Sprinkle',
  'Granny Smudge',
  'Tooth Decay',
  'Midnight Snack',
  'Gone Off',
  'Best Before',
  'Loud Crisps',
  'Left Sock',
  'Hollow Bunny',
  'Wrong Tin',
];

export const MAX_NAME = 14;
const MAX_CODE_POINTS = 80; // one emoji can be built from many

const lower = (name) => name.toLocaleLowerCase('en');
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
const letters = (text) => [...graphemes.segment(text)].map(({ segment }) => segment);

/** Plain text, one line, at most MAX_NAME characters. Pages still print it as text, never as HTML. */
export function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  const text = [...raw.slice(0, 200)]
    .slice(0, MAX_CODE_POINTS)
    .join('')
    .normalize('NFC')
    .replace(/(?!\u200d)[\p{C}\p{Zl}\p{Zp}]/gu, ' ') // control and direction marks, but not the joiner inside emoji
    .replace(/\p{M}{3,}/gu, '') // piles of accents that spill over other lines
    .replace(/\s+/g, ' ')
    .trim();
  const name = letters(text).slice(0, MAX_NAME).join('').trim();
  const isVisible = /[\p{L}\p{N}\p{S}\p{P}]/u.test(name);
  return isVisible ? name : '';
}

/** "Sam", then "Sam 2", "Sam 3"... */
export function uniqueName(name, taken) {
  const used = new Set(taken.map(lower));
  let candidate = name;
  for (let n = 2; used.has(lower(candidate)); n++) {
    const suffix = ` ${n}`;
    const start = letters(name)
      .slice(0, MAX_NAME - suffix.length)
      .join('');
    candidate = start.trimEnd() + suffix;
  }
  return candidate;
}

export function funnyName(taken, random = Math.random) {
  const used = new Set(taken.map(lower));
  const free = NAMES.filter((name) => !used.has(lower(name)));
  const choices = free.length ? free : NAMES;
  return uniqueName(choices[Math.floor(random() * choices.length)], taken);
}
