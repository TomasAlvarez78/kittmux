import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keyName } from './input.js';
import { fit, textWidth } from './render.js';
import { SETTINGS } from './settings.js';
import { cleanName } from './state.js';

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

export function resolveFolder(text, base) {
  const expanded = text.trim().replace(/^~(?=$|[\\/])/, os.homedir());
  return path.resolve(base, expanded || '.');
}

/** Completes the last part of a folder path as far as it's unambiguous. */
export function completeFolder(text, base) {
  const cut = Math.max(text.lastIndexOf('/'), path.sep === '\\' ? text.lastIndexOf('\\') : -1) + 1;
  const start = text === '~' ? 1 : cut;
  const typed = text.slice(start);
  if (text === '~') return `~${path.sep}`;
  let names;
  try {
    const parent = resolveFolder(text.slice(0, start), base);
    const same = path.sep === '\\' || process.platform === 'darwin'
      ? (n) => n.toLowerCase().startsWith(typed.toLowerCase())
      : (n) => n.startsWith(typed);
    names = fs.readdirSync(parent)
      .filter((n) => same(n) && (typed.startsWith('.') || !n.startsWith('.')))
      .filter((n) => fs.statSync(path.join(parent, n), { throwIfNoEntry: false })?.isDirectory());
  } catch {
    return text;
  }
  if (!names.length) return text;
  let common = names[0];
  for (const n of names) while (!n.startsWith(common)) common = common.slice(0, -1);
  if (common.length < typed.length) return text;
  return text.slice(0, start) + common + (names.length === 1 ? path.sep : '');
}

const isFolder = (folder) => fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() === true;

/** One line of editable text. With `base`, it's a folder path relative to it. */
class TextField {
  constructor(value, base = null) {
    this.value = value;
    this.base = base;
  }

  input(token) {
    if (token.type === 'paste') this.#type(token.text.split(/[\r\n]/)[0]);
    if (token.type !== 'key') return;
    const key = keyName(token.raw);
    if (key === 'tab' && this.base !== null) this.value = completeFolder(this.value, this.base);
    else if (key === 'backspace') this.value = [...this.value].slice(0, -1).join('');
    else if (key === 'ctrl+u') this.value = '';
    else this.#type(token.raw);
  }

  #type(text) {
    if (!/\p{Cc}/u.test(text)) this.value += text; // Ignores arrows and other control keys.
  }

  get folder() {
    return resolveFolder(this.value, this.base);
  }

  draw(grid, t, x, y, w) {
    const shown = fit(this.value, w - 3, true);
    grid.text(x, y, `❯ ${shown}`, t.text, w);
    grid.cursor = { x: x + 2 + textWidth(shown), y };
  }
}

const FOLDER_HINT = 'Enter to open · Tab to complete · Ctrl+U to clear · Esc to go back';

/** Asks for a tool, then a folder. `choices` is [{ id, name, installed }]. */
export class Picker {
  constructor({ choices, cwd, onDone }) {
    this.choices = choices;
    this.field = new TextField(cwd, cwd);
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
    if (key === 'esc') this.step = 'tool';
    else if (key === 'enter') {
      const { folder } = this.field;
      if (isFolder(folder)) {
        this.onDone(this.choices[this.index].id, folder);
        return true;
      }
      this.error = 'That folder doesn\'t exist';
    } else this.field.input(token);
    return false;
  }

  click(index) {
    this.error = '';
    this.index = index;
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
      if (this.choices[this.index].installed) this.step = 'folder';
      else this.error = `${this.choices[this.index].name} isn't installed or isn't on PATH`;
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
    const { x, y, w } = box(grid, t, `${this.choices[this.index].name}: which folder?`, 70, 6);
    this.field.draw(grid, t, x, y + 1, w);
    grid.text(x, y + 3, this.error || FOLDER_HINT, this.error ? t.error : t.dim, w);
  }
}

/** Asks for a workspace's name and, when `cwd` is given, its folder. */
export class WorkspaceForm {
  constructor({ title, name = '', cwd = null, onDone }) {
    this.title = title;
    this.name = new TextField(name);
    this.folder = cwd === null ? null : new TextField(cwd, cwd);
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
    else if (!cleanName(this.name.value)) this.error = 'Type a name first';
    else if (this.step === 'name' && this.folder) this.step = 'folder';
    else if (this.folder && !isFolder(this.folder.folder)) this.error = 'That folder doesn\'t exist';
    else {
      this.onDone(cleanName(this.name.value), this.folder?.folder);
      return true;
    }
    return false;
  }

  draw(grid, t) {
    const asksName = this.step === 'name';
    const { x, y, w } = box(grid, t, asksName ? this.title : `${cleanName(this.name.value)}: which folder?`, 70, 6);
    this[this.step].draw(grid, t, x, y + 1, w);
    const hint = asksName ? 'Type a name · Enter to continue · Esc to cancel' : FOLDER_HINT;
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
  ['v  -', 'new session to the right, or below'],
  ['h j k l, arrows', 'move between panes'],
  ['1 to 9', 'go to a session'],
  ['o', 'go to the next session that needs you'],
  ['z', 'zoom the current pane'],
  ['r', 'resize (arrows, then Esc)'],
  ['e', 'scroll back (arrows, PgUp, then Esc)'],
  ['w', 'choose a workspace'],
  ['N  W  D', 'new, rename or close a workspace'],
  ['b', 'show or hide the sidebar'],
  ['x', 'close the current pane'],
  ['s', 'settings'],
  ['q', 'quit; your layout is saved'],
];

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
    grid.text(x, y + keys.length + 2, 'Any key to close', t.dim, w);
    grid.area(0, 0, grid.cols, grid.rows, { type: 'dialog', value: true });
  }
}

/** Changes settings. `onChange(key)` runs after each change, `onKeys` opens the key list. */
export class SettingsDialog {
  constructor(settings, { onChange, onKeys }) {
    this.settings = settings;
    this.onChange = onChange;
    this.onKeys = onKeys;
    this.rows = [];
    for (const [key, { section, label }] of Object.entries(SETTINGS)) {
      if (this.rows.findLast((r) => r.heading)?.label !== section) this.rows.push({ heading: true, label: section });
      this.rows.push({ key, label });
    }
    this.rows.push({ label: 'See all keys' });
    this.index = 1;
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
      const value = fit(row.key ? `‹ ${this.settings.label(row.key)} ›` : '›', w - 4);
      grid.text(x, line, `${on ? '❯' : ' '} ${row.label}`, on ? t.strongAccent : t.text, w - textWidth(value) - 1);
      const valueAt = x + w - textWidth(value);
      grid.text(valueAt, line, value, on ? t.strongAccent : t.dim);
      // The label works as a switch, but only selects settings with several values.
      const simple = !row.key || SETTINGS[row.key].type === 'bool';
      grid.area(x, line, w, 1, { type: 'dialog', value: { index, by: simple ? 1 : 0 } });
      if (!simple) {
        grid.area(valueAt, line, textWidth(value), 1, { type: 'dialog', value: { index, by: 1 } });
        grid.area(valueAt, line, 2, 1, { type: 'dialog', value: { index, by: -1 } });
      }
    });
    if (hint) grid.text(x, y + h - 1, '↑↓ to move · ←→ or click to change · Esc to close', t.dim, w);
  }
}
