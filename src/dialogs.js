import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keyName } from './input.js';
import { fit, textWidth } from './render.js';
import { SETTINGS } from './settings.js';

/** Draws a centred box and returns where its content starts. */
function box(grid, t, title, width, height) {
  const w = Math.min(width, grid.cols);
  const h = Math.min(height, grid.rows);
  const x = Math.floor((grid.cols - w) / 2);
  const y = Math.floor((grid.rows - h) / 2);
  grid.fill(x, y, w, h, t.text);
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

/** Asks for a tool, then a folder. `choices` is [{ id, name, installed }]. */
export class Picker {
  constructor({ choices, cwd, onDone }) {
    this.choices = choices;
    this.base = cwd;
    this.folder = cwd;
    this.onDone = onDone;
    this.index = Math.max(0, choices.findIndex((c) => c.installed));
    this.step = 'tool';
    this.error = '';
  }

  /** Returns true when the dialog should close. */
  input(token) {
    this.error = '';
    if (token.type === 'paste') {
      if (this.step === 'folder') this.#type(token.text.split(/[\r\n]/)[0]);
      return false;
    }
    const key = keyName(token.raw);
    if (key === 'ctrl+c') return true;
    return this.step === 'tool' ? this.#toolKey(key) : this.#folderKey(key, token.raw);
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

  #folderKey(key, raw) {
    if (key === 'esc') this.step = 'tool';
    else if (key === 'enter') {
      const folder = resolveFolder(this.folder, this.base);
      if (fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
        this.onDone(this.choices[this.index].id, folder);
        return true;
      }
      this.error = 'That folder doesn\'t exist';
    } else if (key === 'tab') this.folder = completeFolder(this.folder, this.base);
    else if (key === 'backspace') this.folder = [...this.folder].slice(0, -1).join('');
    else if (key === 'ctrl+u') this.folder = '';
    else this.#type(raw);
    return false;
  }

  #type(text) {
    if (!/\p{Cc}/u.test(text)) this.folder += text; // Ignores arrows and other control keys.
  }

  draw(grid, t) {
    if (this.step === 'tool') {
      const { x, y, w } = box(grid, t, 'New session', 46, this.choices.length + 5);
      this.choices.forEach((c, i) => {
        const on = i === this.index;
        grid.text(x, y + 1 + i, `${on ? '❯' : ' '} ${i + 1} ${c.name}${c.installed ? '' : ' (not found)'}`, on ? t.strongAccent : c.installed ? t.text : t.dim, w);
      });
      grid.text(x, y + this.choices.length + 2, this.error || 'Enter to choose · Esc to cancel', this.error ? t.error : t.dim, w);
      return;
    }
    const { x, y, w } = box(grid, t, `${this.choices[this.index].name}: which folder?`, 70, 6);
    const shown = fit(this.folder, w - 3, true);
    grid.text(x, y + 1, `❯ ${shown}`, t.text, w);
    grid.text(x, y + 3, this.error || 'Enter to open · Tab to complete · Ctrl+U to clear · Esc to go back', this.error ? t.error : t.dim, w);
    grid.cursor = { x: x + 2 + textWidth(shown), y: y + 1 };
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

  draw(grid, t) {
    const { x, y, w } = box(grid, t, 'Are you sure?', textWidth(this.question) + 6, 6);
    grid.text(x, y + 1, this.question, t.text, w);
    grid.text(x, y + 3, 'y for yes · n for no', t.dim, w);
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

  draw(grid, t) {
    const keys = [...KEYS, [this.prefix, `send ${this.prefix} to the program`]];
    const { x, y, w } = box(grid, t, `Press ${this.prefix}, then`, 62, keys.length + 5);
    keys.forEach(([key, what], i) => {
      grid.text(x, y + 1 + i, key, t.strongAccent, 17);
      grid.text(x + 18, y + 1 + i, what, t.text, w - 18);
    });
    grid.text(x, y + keys.length + 2, 'Any key to close', t.dim, w);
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
      const on = first + i === this.index;
      const value = fit(row.key ? `‹ ${this.settings.label(row.key)} ›` : '›', w - 4);
      grid.text(x, line, `${on ? '❯' : ' '} ${row.label}`, on ? t.strongAccent : t.text, w - textWidth(value) - 1);
      grid.text(x + w - textWidth(value), line, value, on ? t.strongAccent : t.dim);
    });
    if (hint) grid.text(x, y + h - 1, '↑↓ to move · ←→ to change · Esc to close', t.dim, w);
  }
}
