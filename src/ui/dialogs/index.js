import os from 'node:os';
import path from 'node:path';
import {
  completeName, isFolder, listFolder, resolveFolder, showFolder, splitTyped,
} from '../../system/files.js';
import { keyName } from '../../terminal/input.js';
import { fit, textWidth } from '../render.js';
import { SETTINGS } from '../../system/settings.js';
import { ago } from '../sidebar.js';
import { drawCat, meow } from '../cats.js';
import { editAction } from '../../terminal/editing-keys.js';
import { cleanName } from '../../system/text.js';
import { Line } from '../line.js';
import { locateTool, toolAt } from '../../system/tools.js';

/**
 * Draws a centred box and returns where its content starts. Clicks outside it close the dialog.
 * Clickable parts are { type: 'dialog', value }, and the value goes to the dialog's click().
 */
function box(grid, t, title, width, height) {
  const w = Math.min(width, grid.cols);
  const h = Math.min(height, grid.rows);
  const x = Math.floor((grid.cols - w) / 2);
  const y = Math.floor((grid.rows - h) / 2);
  grid.fill(x, y, w, h, t.text);
  grid.area(0, 0, grid.cols, grid.rows, { type: 'outside' });
  grid.area(x, y, w, h, { type: 'dialog' });
  grid.text(x, y, `╭${'─'.repeat(w - 2)}╮`, t.accent);
  grid.text(x, y + h - 1, `╰${'─'.repeat(w - 2)}╯`, t.accent);
  for (let r = y + 1; r < y + h - 1; r++) {
    grid.set(x, r, '│', t.accent);
    grid.set(x + w - 1, r, '│', t.accent);
  }
  grid.text(x + 2, y, ` ${title} `, t.strong, w - 4);
  return { x: x + 2, y: y + 1, w: w - 4, h: h - 2 };
}

/** One line of editable text. */
class TextField extends Line {
  input(token) {
    if (token.type === 'paste') this.#type(token.text.split(/[\r\n]/)[0]);
    if (token.type !== 'key') return;
    const action = editAction(token);
    if (action) this.act(action);
    else this.#type(token.raw);
  }

  #type(text) {
    if (!/\p{Cc}/u.test(text)) this.insert(text); // Ignores other control keys.
  }

  draw(grid, t, x, y, w) {
    const before = fit(this.value.slice(0, this.at), w - 3, true);
    const at = grid.text(x, y, `❯ ${before}`, t.text, w);
    grid.text(at, y, this.value.slice(this.at), t.text, Math.max(0, x + w - at));
    grid.cursor = { x: x + 2 + textWidth(before), y };
  }
}

const UP = '..';
const BROWSER_HEIGHT = 17;

/**
 * A folder path that can be typed or browsed. `folder` is what's chosen right now.
 * With `command`, it looks for that program: `file` is the one found there, or null.
 */
export class FolderField {
  constructor(cwd, command = null) {
    this.base = cwd;
    this.command = command;
    this.text = new TextField(showFolder(cwd));
    this.#update();
  }

  input(token) {
    const key = token.type === 'key' ? keyName(token.raw) : '';
    const n = this.names.length;
    const chosen = this.names[this.index];
    if (key === 'down') this.index = Math.min(n - 1, this.index + 1);
    else if (key === 'up') this.index = Math.max(-1, this.index - 1);
    else if (key === 'pagedown') this.index = Math.min(n - 1, this.index + 10);
    else if (key === 'pageup') this.index = Math.max(Math.min(n - 1, 0), this.index - 10);
    else if (key === 'left') this.#enter(UP);
    else if ((key === 'right' || key === 'tab') && chosen) this.#enter(chosen);
    else {
      if (key === 'tab') {
        const { text, complete } = completeName(this.typed, this.listing.folders);
        this.text.value = this.parent + text + (complete ? path.sep : '');
      } else this.text.input(token);
      // Windows copies paths with quotes around them.
      if (this.command) this.text.value = this.text.value.replaceAll('"', '');
      this.#update();
      return;
    }
    this.#choose();
  }

  click(name) {
    this.#enter(name);
  }

  #enter(name) {
    const inside = resolveFolder(this.parent, this.base);
    // Going up from a half-typed name only clears the name.
    if (name !== UP) this.text.value = this.parent + name + path.sep;
    else this.text.value = this.typed ? this.parent : showFolder(path.dirname(inside));
    this.#update();
  }

  /** Reads the folder being typed, and lists the ones inside that match. */
  #update() {
    [this.parent, this.typed] = splitTyped(this.text.value);
    const inside = resolveFolder(this.parent, this.base);
    if (this.inside !== inside) {
      this.inside = inside;
      this.listing = listFolder(inside);
    }
    const typed = this.typed.toLowerCase();
    const shown = this.listing.folders.filter((n) => typed.startsWith('.') || !n.startsWith('.'));
    const starts = shown.filter((n) => n.toLowerCase().startsWith(typed));
    const contains = shown.filter((n) => !starts.includes(n) && n.toLowerCase().includes(typed));
    const up = !typed && path.dirname(inside) !== inside ? [UP] : [];
    this.names = [...up, ...starts, ...contains];
    this.index = -1; // Nothing highlighted: Enter uses what's typed.
    this.#choose();
  }

  #choose() {
    const name = this.names[this.index];
    this.folder = name ? path.resolve(this.inside, name) : resolveFolder(this.text.value, this.base);
    this.file = this.command ? toolAt(this.folder, this.command) : null;
    this.exists = this.command ? this.file !== null : isFolder(this.folder);
  }

  /** Draws the field, where it leads and the folders inside, in as many rows as there are. */
  draw(grid, t, { x, y, w, h }, error) {
    this.text.draw(grid, t, x, y, w);
    if (this.index >= 0) grid.cursor = null;
    if (h >= 2) {
      let label = this.exists ? 'Opens in ' : 'No folder at ';
      if (this.command) label = this.exists ? 'Found ' : `No ${this.command} in `;
      const at = grid.text(x, y + 1, label, this.exists ? t.dim : t.error, w);
      grid.text(at, y + 1, fit(this.file ?? this.folder, x + w - at, true), this.exists ? t.strong : t.error);
    }
    if (h >= 3) {
      const hint = this.command ? '↑↓ → ← browse · Enter to use it · Ctrl+U, Enter: automatic'
        : '↑↓ choose · → go in · ← go up · Enter to open here · Esc back';
      grid.text(x, y + h - 1, error || hint, error ? t.error : t.dim, w);
    }
    const room = h - 5;
    if (room < 1) return;
    const top = y + 3;
    const n = this.names.length;
    if (!n || this.listing.error) {
      const problem = this.listing.error || (this.typed ? 'No folder matches' : 'No folders in here');
      grid.text(x + 2, top + (room > n ? n : 0), problem, t.dim, w - 2);
      if (!n || room <= n) return;
    }
    const count = n > room ? Math.max(1, room - 1) : n;
    const first = Math.max(0, Math.min(this.index - Math.floor(count / 2), n - count));
    this.names.slice(first, first + count).forEach((name, i) => {
      const on = first + i === this.index;
      grid.text(x, top + i, `${on ? '❯' : ' '} ${name}${path.sep}`, on ? t.strongAccent : t.text, w);
      grid.area(x, top + i, w, 1, { type: 'dialog', value: name });
    });
    if (count === n || room < 2) return;
    const after = n - first - count;
    const more = [first && `↑ ${first} more`, after && `↓ ${after} more`].filter(Boolean).join(' · ');
    grid.text(x + 2, top + count, more, t.dim, w - 2);
  }
}

const PLACES = [['row', 'Right', 'side by side'], ['col', 'Below', 'one above the other']];

/** Asks where a new session goes. `room` is { row, col }, which say if there's room beside and below. */
class PlaceStep {
  constructor(room, dir) {
    this.room = room;
    this.dir = room[dir] ? dir : PLACES.find(([d]) => room[d])[0];
    this.error = '';
  }

  /** Returns true once a place is chosen. */
  key(key) {
    this.error = '';
    if (['up', 'down', 'k', 'j'].includes(key)) {
      const [other] = PLACES.find(([dir]) => dir !== this.dir);
      if (this.room[other]) this.dir = other;
      return false;
    }
    if (key === 'enter') return this.choose(this.dir);
    return key === '1' || key === '2' ? this.choose(PLACES[key - 1][0]) : false;
  }

  choose(dir) {
    if (this.room[dir]) this.dir = dir;
    else this.error = 'This pane is too small for that';
    return this.room[dir];
  }

  draw(grid, t, name) {
    const { x, y, w } = box(grid, t, `${name}: where?`, 46, PLACES.length + 5);
    PLACES.forEach(([dir, label, what], i) => {
      const on = dir === this.dir;
      const room = this.room[dir];
      const row = y + 1 + i;
      grid.area(x, row, w, 1, { type: 'dialog', value: dir });
      const at = grid.text(x, row, `${on ? '❯' : ' '} ${i + 1} ${label}   `, on ? t.strongAccent : room ? t.text : t.dim, w);
      grid.text(at, row, room ? what : 'no room', t.dim, Math.max(0, x + w - at));
    });
    grid.text(x, y + PLACES.length + 2, this.error || 'Enter to choose · Esc to go back', this.error ? t.error : t.dim, w);
  }
}

/**
 * Asks for a tool, where to put it, then a folder. `choices` is [{ id, name, installed }].
 * `places` is { row, col }, which say if there's room beside and below, or null not to ask.
 * `dir` is the one to start on.
 */
export class Picker {
  constructor({ choices, cwd, places = null, dir = 'row', onDone }) {
    this.choices = choices;
    this.field = new FolderField(cwd);
    this.place = places && new PlaceStep(places, dir);
    this.onDone = onDone;
    this.index = Math.max(0, choices.findIndex((c) => c.installed));
    this.step = 'tool';
    this.error = '';
  }

  /** Returns true when the dialog should close. */
  input(token) {
    this.error = '';
    const key = token.type === 'key' ? keyName(token.raw) : '';
    if (key === 'ctrl+c') return true;
    if (this.step === 'tool') return this.#toolKey(key);
    if (this.step === 'place') {
      if (key === 'esc') this.step = 'tool';
      else if (this.place.key(key)) this.step = 'folder';
    } else if (key === 'esc') this.step = this.place ? 'place' : 'tool';
    else if (key === 'enter') {
      const { folder } = this.field;
      if (isFolder(folder)) {
        this.onDone(this.choices[this.index].id, folder, this.place?.dir ?? null);
        return true;
      }
      this.error = 'That folder doesn\'t exist';
    } else this.field.input(token);
    return false;
  }

  click(value) {
    this.error = '';
    if (this.step === 'folder') {
      this.field.click(value);
      return false;
    }
    if (this.step === 'place') {
      if (this.place.choose(value)) this.step = 'folder';
      return false;
    }
    this.index = value;
    return this.#toolKey('enter');
  }

  #toolKey(key) {
    const n = this.choices.length;
    if (key === 'esc' || key === 'q') return true;
    if (key === 'up' || key === 'k') this.index = (this.index + n - 1) % n;
    if (key === 'down' || key === 'j') this.index = (this.index + 1) % n;
    const number = Number(key);
    if (number >= 1 && number <= n) this.index = number - 1;
    if (key === 'enter' || (number >= 1 && number <= n)) {
      if (this.choices[this.index].installed) this.step = this.place ? 'place' : 'folder';
      else this.error = 'Not found. Set where it is in Settings';
    }
    return false;
  }

  draw(grid, t) {
    if (this.step === 'tool') {
      const { x, y, w } = box(grid, t, 'New session', 46, this.choices.length + 5);
      this.choices.forEach((c, i) => {
        const on = i === this.index;
        grid.area(x, y + 1 + i, w, 1, { type: 'dialog', value: i });
        grid.text(x, y + 1 + i, `${on ? '❯' : ' '} ${i + 1} ${c.name}${c.installed ? '' : ' (not found)'}`, on ? t.strongAccent : c.installed ? t.text : t.dim, w);
      });
      grid.text(x, y + this.choices.length + 2, this.error || 'Enter to choose · Esc to cancel', this.error ? t.error : t.dim, w);
      return;
    }
    const { name } = this.choices[this.index];
    if (this.step === 'place') {
      this.place.draw(grid, t, name);
      return;
    }
    const inner = box(grid, t, `${name}: which folder?`, 70, BROWSER_HEIGHT);
    this.field.draw(grid, t, inner, this.error);
  }
}

/** Asks for a workspace's name and, when `cwd` is given, its folder. */
export class WorkspaceForm {
  constructor({ title, name = '', cwd = null, hint = '', onDone }) {
    this.title = title;
    this.hint = hint; // What an empty name does, if it's allowed.
    this.name = new TextField(name);
    this.folder = cwd === null ? null : new FolderField(cwd);
    this.onDone = onDone;
    this.step = 'name';
    this.error = '';
  }

  input(token) {
    this.error = '';
    const key = token.type === 'key' ? keyName(token.raw) : '';
    if (key === 'ctrl+c') return true;
    if (key === 'esc') {
      if (this.step === 'name') return true;
      this.step = 'name';
    } else if (key !== 'enter') this[this.step].input(token);
    else if (!cleanName(this.name.value) && !this.hint) this.error = 'Type a name first';
    else if (this.step === 'name' && this.folder) this.step = 'folder';
    else if (this.folder && !isFolder(this.folder.folder)) this.error = 'That folder doesn\'t exist';
    else {
      this.onDone(cleanName(this.name.value), this.folder?.folder);
      return true;
    }
    return false;
  }

  click(name) {
    this.error = '';
    if (this.step === 'folder') this.folder.click(name);
    return false;
  }

  draw(grid, t) {
    if (this.step === 'folder') {
      const inner = box(grid, t, `${cleanName(this.name.value)}: which folder?`, 70, BROWSER_HEIGHT);
      this.folder.draw(grid, t, inner, this.error);
      return;
    }
    const { x, y, w } = box(grid, t, this.title, 70, 6);
    this.name.draw(grid, t, x, y + 1, w);
    const hint = this.hint || 'Type a name · Enter to continue · Esc to cancel';
    grid.text(x, y + 3, this.error || hint, this.error ? t.error : t.dim, w);
  }
}

/** Chooses a workspace. */
export class WorkspaceList {
  constructor({ workspaces, active, onDone }) {
    this.workspaces = workspaces;
    this.index = workspaces.indexOf(active);
    this.onDone = onDone;
  }

  input(token) {
    const key = token.type === 'key' ? keyName(token.raw) : '';
    const n = this.workspaces.length;
    if (['esc', 'q', 'ctrl+c'].includes(key)) return true;
    if (key === 'up' || key === 'k') this.index = (this.index + n - 1) % n;
    if (key === 'down' || key === 'j') this.index = (this.index + 1) % n;
    const number = Number(key);
    const direct = number >= 1 && number <= Math.min(n, 9);
    if (direct) this.index = number - 1;
    if (!direct && key !== 'enter') return false;
    return this.click(this.index);
  }

  click(index) {
    this.onDone(this.workspaces[index]);
    return true;
  }

  draw(grid, t) {
    const { x, y, w, h } = box(grid, t, 'Workspaces', 56, this.workspaces.length + 5);
    const room = Math.max(1, h - 3);
    const first = Math.max(0, Math.min(this.index - room + 1, this.workspaces.length - room));
    this.workspaces.slice(first, first + room).forEach((ws, i) => {
      const at = first + i;
      const on = at === this.index;
      const count = ws.panes.size === 1 ? '1 session' : `${ws.panes.size} sessions`;
      const number = at < 9 ? at + 1 : ' ';
      grid.area(x, y + i, w, 1, { type: 'dialog', value: at });
      grid.text(x, y + i, `${on ? '❯' : ' '} ${number} ${ws.name}`, on ? t.strongAccent : t.text, w - count.length - 1);
      grid.text(x + w - count.length, y + i, count, t.dim);
    });
    if (h >= 4) grid.text(x, y + h - 1, 'Enter to open · Esc to cancel', t.dim, w);
  }
}

export class Confirm {
  constructor(question, onYes) {
    this.question = question;
    this.onYes = onYes;
  }

  input(token) {
    const key = token.type === 'key' ? keyName(token.raw).toLowerCase() : '';
    if (key === 'y') this.onYes();
    return ['y', 'n', 'esc', 'ctrl+c', 'q'].includes(key);
  }

  click(yes) {
    if (yes) this.onYes();
    return true;
  }

  draw(grid, t) {
    const { x, y, w } = box(grid, t, 'Are you sure?', textWidth(this.question) + 6, 6);
    grid.text(x, y + 1, this.question, t.text, w);
    for (const [label, at, value] of [[' Yes (y) ', 0, true], [' No (n) ', 12, false]]) {
      grid.text(x + at, y + 3, label, t.strongAccent, w - at);
      grid.area(x + at, y + 3, label.length, 1, { type: 'dialog', value });
    }
  }
}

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

/**
 * Recent conversations of every tool. `items` is [{ agent, id, title, cwd, time, busy }], newest
 * first. Typing searches. `onDone(item, dir)` resumes one; `isHere(item)` says it's already open
 * in kittmux, so there's no need to ask where it goes.
 */
export class HistoryList {
  constructor({ items, cwd, places = null, dir = 'row', isHere, onDone }) {
    this.items = items;
    this.cwd = cwd;
    this.place = places && new PlaceStep(places, dir);
    this.isHere = isHere;
    this.onDone = onDone;
    this.search = new TextField('');
    this.onlyHere = false;
    this.step = 'list';
    this.index = 0;
    this.error = '';
  }

  get shown() {
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean);
    return this.items.filter((c) => {
      const text = `${c.agent.name} ${c.title} ${c.cwd}`.toLowerCase();
      return (!this.onlyHere || c.cwd === this.cwd) && words.every((word) => text.includes(word));
    });
  }

  input(token) {
    this.error = '';
    const key = token.type === 'key' ? keyName(token.raw) : '';
    if (key === 'ctrl+c') return true;
    if (this.step === 'place') {
      if (key === 'esc') this.step = 'list';
      else if (this.place.key(key)) return this.#finish();
      return false;
    }
    const n = this.shown.length;
    if (key === 'esc') return true;
    if (key === 'enter') return this.#choose();
    if (key === 'up') this.index = Math.max(0, this.index - 1);
    else if (key === 'down') this.index = Math.max(0, Math.min(n - 1, this.index + 1));
    else if (key === 'pageup') this.index = Math.max(0, this.index - 10);
    else if (key === 'pagedown') this.index = Math.max(0, Math.min(n - 1, this.index + 10));
    else {
      if (key === 'tab') this.onlyHere = !this.onlyHere;
      else this.search.input(token);
      this.index = 0;
    }
    return false;
  }

  click(value) {
    this.error = '';
    if (this.step === 'place') return this.place.choose(value) && this.#finish();
    this.index = value;
    return this.#choose();
  }

  #choose() {
    const item = this.shown[this.index];
    if (!item) return false;
    if (this.isHere(item)) return this.#finish();
    if (item.busy) this.error = 'It\'s open in another window. Close it there first';
    else if (!this.place) return this.#finish();
    else this.step = 'place';
    return false;
  }

  #finish() {
    this.onDone(this.shown[this.index], this.place?.dir ?? null);
    return true;
  }

  draw(grid, t) {
    const items = this.shown;
    if (this.step === 'place') {
      this.place.draw(grid, t, items[this.index].agent.name);
      return;
    }
    const { x, y, w, h } = box(grid, t, 'Recent conversations', 90, 24);
    this.search.draw(grid, t, x, y, w);
    const room = Math.max(1, h - 4);
    const first = Math.max(0, Math.min(this.index - Math.floor(room / 2), items.length - room));
    const now = Date.now();
    items.slice(first, first + room).forEach((c, i) => {
      const on = first + i === this.index;
      const row = y + 2 + i;
      const end = c.busy && !this.isHere(c) ? `open · ${ago(c.time, now)}` : ago(c.time, now);
      const place = w >= 60 ? fit(path.basename(c.cwd) || c.cwd, 16) : '';
      const endAt = x + w - textWidth(end);
      const placeAt = x + w - 12 - textWidth(place) - 1;
      const at = grid.text(x, row, `${on ? '❯' : ' '} ${c.agent.name.padEnd(13)}`, on ? t.strongAccent : t.dim, w);
      grid.text(at, row, c.title, on ? t.strong : t.text, Math.max(0, (place ? placeAt : endAt) - at - 1));
      grid.text(placeAt, row, place, t.dim);
      grid.text(endAt, row, end, t.dim);
      grid.area(x, row, w, 1, { type: 'dialog', value: first + i });
    });
    if (!items.length) grid.text(x + 2, y + 2, this.items.length ? 'Nothing matches' : 'No conversations on this computer yet', t.dim, w - 2);
    const hint = `Type to search · Enter to resume · Tab: ${this.onlyHere ? 'all folders' : 'this folder only'} · Esc`;
    if (h >= 4) grid.text(x, y + h - 1, this.error || hint, this.error ? t.error : t.dim, w);
  }
}

/** A file as a person would type it. */
const showFile = (file) => showFolder(path.dirname(file)) + path.basename(file);

/** Asks where an AI tool is. Gives its file, '' to look for it automatically, or null for no change. */
export class ToolPath {
  constructor({ name, command, file, onDone }) {
    this.name = name;
    this.command = command;
    this.field = new FolderField(file ? path.dirname(file) : os.homedir(), command);
    this.before = this.field.text.value;
    this.onDone = onDone;
    this.error = '';
  }

  input(token) {
    this.error = '';
    const { field } = this;
    const key = token.type === 'key' ? keyName(token.raw) : '';
    if (key === 'ctrl+c') return true;
    if (key === 'esc') this.onDone(null);
    else if (key !== 'enter') {
      field.input(token);
      return false;
    } else if (field.index < 0 && !field.text.value.trim()) this.onDone('');
    else if (field.file) this.onDone(field.index < 0 && field.text.value === this.before ? null : field.file);
    else {
      if (field.index >= 0) field.click(field.names[field.index]);
      else this.error = `There's no ${this.command} here. Paste its path, or browse to its folder`;
      return false;
    }
    return true;
  }

  click(name) {
    this.error = '';
    this.field.click(name);
    return false;
  }

  draw(grid, t) {
    this.field.draw(grid, t, box(grid, t, `Where is ${this.name}?`, 70, BROWSER_HEIGHT), this.error);
  }
}

/** Changes settings. `onChange(key)` runs after each change, `onKeys` opens the key list. */
export class SettingsDialog {
  constructor(settings, { key: start = null, onChange, onKeys, onFile }) {
    this.settings = settings;
    this.onChange = onChange;
    this.onKeys = onKeys;
    this.onFile = onFile;
    this.rows = [];
    for (const [key, { section, label, command }] of Object.entries(SETTINGS)) {
      if (this.rows.findLast((r) => r.heading)?.label !== section) this.rows.push({ heading: true, label: section });
      const found = command && locateTool(command);
      this.rows.push({ key, label, value: command && (found ? showFile(found.file) : 'Not found') });
    }
    this.rows.push({ label: 'See all keys' });
    this.index = Math.max(1, this.rows.findIndex((r) => r.key && r.key === start));
  }

  input(token) {
    if (token.type !== 'key') return false;
    const key = keyName(token.raw);
    if (['esc', 'q', 'ctrl+c'].includes(key)) return true;
    if (key === 'up' || key === 'k') this.#move(-1);
    else if (key === 'down' || key === 'j') this.#move(1);
    else if (key === 'left' || key === 'h') this.#change(-1);
    else if (['right', 'l', ' ', 'enter'].includes(key)) this.#change(1);
    return false;
  }

  #move(by) {
    const n = this.rows.length;
    do this.index = (this.index + by + n) % n; while (this.rows[this.index].heading);
  }

  /** Clicking a value changes it: ‹ goes back, anywhere else goes forward. */
  click({ index, by }) {
    this.index = index;
    if (by) this.#change(by);
    return false;
  }

  #change(by) {
    const { key } = this.rows[this.index];
    if (!key) {
      if (by > 0) this.onKeys();
      return;
    }
    if (SETTINGS[key].type === 'file') {
      if (by > 0) this.onFile(key);
      return;
    }
    this.settings.step(key, by);
    this.onChange(key);
  }

  draw(grid, t) {
    const { x, y, w, h } = box(grid, t, 'Settings', 58, this.rows.length + 4);
    const hint = h >= 4; // A tiny window has room for settings only.
    const room = Math.max(1, hint ? h - 2 : h);
    const first = Math.max(0, Math.min(this.index - room + 1, this.rows.length - room));
    this.rows.slice(first, first + room).forEach((row, i) => {
      const line = y + i;
      if (row.heading) {
        grid.text(x, line, row.label, t.strong, w);
        return;
      }
      const index = first + i;
      const on = index === this.index;
      const value = row.value ? `${fit(row.value, Math.max(1, w - textWidth(row.label) - 6), true)} ›`
        : fit(row.key ? `‹ ${this.settings.label(row.key)} ›` : '›', w - 4);
      grid.text(x, line, `${on ? '❯' : ' '} ${row.label}`, on ? t.strongAccent : t.text, w - textWidth(value) - 1);
      const valueAt = x + w - textWidth(value);
      grid.text(valueAt, line, value, on ? t.strongAccent : t.dim);
      // The label works as a switch, but only selects settings with several values.
      const simple = !row.key || ['bool', 'file'].includes(SETTINGS[row.key].type);
      grid.area(x, line, w, 1, { type: 'dialog', value: { index, by: simple ? 1 : 0 } });
      if (!simple) {
        grid.area(valueAt, line, textWidth(value), 1, { type: 'dialog', value: { index, by: 1 } });
        grid.area(valueAt, line, 2, 1, { type: 'dialog', value: { index, by: -1 } });
      }
    });
    if (hint) grid.text(x, y + h - 1, '↑↓ to move · ←→ or click to change · Esc to close', t.dim, w);
  }
}
