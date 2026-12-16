import { drawCat, meow } from '../cats.js';
import { box } from './box.js';

const KEYS = [
  ['c', 'new session'],
  ['H', 'history: resume an earlier conversation'],
  ['n', 'name this session'],
  ['v  -', 'split: new session to the right, or below'],
  ['h j k l, arrows', 'move between panes'],
  ['1 to 9', 'go to a session'],
  ['o', 'go to the next session that needs you'],
  ['z', 'zoom the current pane'],
  ['r', 'resize (arrows, then Esc)'],
  ['e', 'scroll back (arrows, PgUp, then Esc)'],
  ['w', 'choose a workspace'],
  ['N  W  D', 'new, rename or close a workspace'],
  ['f  p  u', 'files, plan or usage, in the side panel'],
  ['m', 'my prompts in this session, with their answers'],
  ['t', 'show or hide the to-do under them'],
  ['b', 'show or hide the sidebar'],
  ['x', 'close the current pane'],
  ['s', 'settings'],
  ['q', 'quit; your layout is saved'],
];

// What can follow the command key, most useful first: [what to press, what it does, key to send on a click].
const MENU = [
  ['c', 'new session'], ['o', 'next that needs you'], ['v', 'split to the right'], ['-', 'split below'],
  ['1-9', 'go to a session', null], ['hjkl', 'move between panes', null], ['w', 'workspaces'], ['z', 'zoom'],
  ['f', 'files'], ['p', 'plan'], ['m', 'my prompts'], ['t', 'to-do'], ['u', 'usage'], ['x', 'close the pane'], ['r', 'resize'], ['e', 'scroll back'],
  ['H', 'history'], ['n', 'name this session'], ['b', 'show or hide sidebar'], ['s', 'settings'], ['q', 'quit'], ['U', 'restart to update'], ['?', 'all keys'],
];

/** Shows the keys that can follow the command key, above the last row. As many as fit, and each can be clicked. */
export function drawKeyMenu(grid, t, prefix) {
  const columns = grid.cols >= 56 ? 2 : 1;
  const w = Math.min(grid.cols, columns * 27 + 2);
  const rows = Math.min(Math.ceil(MENU.length / columns), grid.rows - 3);
  if (rows < 1 || w < 12) return;
  const x = Math.floor((grid.cols - w) / 2);
  const y = grid.rows - rows - 3;
  grid.fill(x, y, w, rows + 2, t.text);
  grid.area(x, y, w, rows + 2, { type: 'key', raw: null });
  grid.text(x, y, `╭${'─'.repeat(w - 2)}╮`, t.accent);
  grid.text(x, y + rows + 1, `╰${'─'.repeat(w - 2)}╯`, t.accent);
  grid.text(x + 2, y, ` ${prefix}, then `, t.strong, w - 4);
  for (let r = 0; r < rows; r++) {
    grid.set(x, y + 1 + r, '│', t.accent);
    grid.set(x + w - 1, y + 1 + r, '│', t.accent);
  }
  MENU.slice(0, rows * columns).forEach(([key, what, raw = key], i) => {
    const at = x + 2 + (i % columns) * 27;
    const row = y + 1 + Math.floor(i / columns);
    grid.text(at, row, key, t.strongAccent);
    grid.text(at + 5, row, what, t.text, Math.min(21, x + w - at - 7));
    if (raw) grid.area(at - 1, row, Math.min(26, x + w - at), 1, { type: 'key', raw });
  });
}

export class Help {
  constructor(prefix) {
    this.prefix = prefix;
  }

  input() {
    return true;
  }

  click() {
    return true;
  }

  draw(grid, t) {
    const keys = [...KEYS, [this.prefix, `send ${this.prefix} to the program`]];
    const { x, y, w } = box(grid, t, `Press ${this.prefix}, then`, 62, keys.length + 5);
    keys.forEach(([key, what], i) => {
      grid.text(x, y + 1 + i, key, t.strongAccent, 17);
      grid.text(x + 18, y + 1 + i, what, t.text, w - 18);
    });
    grid.text(x, y + keys.length + 2, meow('Any key to close'), t.dim, w);
    if (grid.rows > keys.length + 4) drawCat(grid, t.accent, { x, y, w, h: 3 }, 'happy');
    grid.area(0, 0, grid.cols, grid.rows, { type: 'dialog', value: true });
  }
}
