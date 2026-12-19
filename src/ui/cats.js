/*
 * Kitty mode: meows in some of kittmux's own words, and cats where there's room to spare.
 * It's off by default, and never touches sessions, files or anything that's copied.
 */

let on = false;

export const setKittyMode = (value) => { on = value; };

const WORDS = {
  working: 'meowrking',
  'waiting for you': 'meowaiting you',
  idle: 'catnapping',
  done: 'purrfect',
  starting: 'stretching',
  '+ New session': '+ Mew session',
  '+ New workspace': '+ Mew workspace',
  '↺ History': '↺ Hisstory',
  '↺ Earlier sessions': '↺ Earlier naps',
  'needs you': 'needs you, meow',
  'has finished': 'has finished, purr',
  'No sessions. Press c to start one, or q to quit.': 'No sessions yet, meow. Press c to start one, or q to quit.',
  'Any key to close': 'Any key to close, any paw will do',
  'Write what\'s left to do in this folder.': 'Write what\'s left to do, meow.',
};

/** Some words the way a cat says them, if kitty mode is on. */
export const meow = (text) => (on && Object.hasOwn(WORDS, text) ? WORDS[text] : text);

const CATS = {
  sitting: [' /\\_/\\', '( o.o )', ' > ^ <'],
  asking: [' /\\_/\\  ?', '( O.O )', ' > ^ <'],
  happy: [' /\\_/\\', '( ^.^ )', ' > ~ <'],
  asleep: ['  |\\_/|   z', ' / -.- \\ z', '(_______)~'],
  stretching: ['  /\\_/\\', ' ( =^.^= )', ' (")_(")___/'],
};

/** Draws a cat with its feet on the last row of an area, if kitty mode is on and it fits there whole. */
export function drawCat(grid, style, { x, y, w, h }, pose = 'sitting') {
  if (!on) return;
  const cat = CATS[pose];
  const width = Math.max(...cat.map((l) => l.length));
  if (width > w || cat.length > h) return;
  cat.forEach((l, i) => grid.text(x + w - width, y + h - cat.length + i, l, style));
}
