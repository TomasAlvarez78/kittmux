import { step, wordStep } from '../line.js';
import { columnAt, cursorRow, widthOf, wrapLines } from './rows.js';

const UNDO_STEPS = 200;
export const TASK = /^(\s*[-*] )\[([ xX])\]/;

/**
 * A text being edited: its lines, the cursor, the selection and what can be undone. `row` and `at`
 * are the cursor's line and its place in it. It knows nothing of files or the screen, except for
 * the `width` that moving up and down needs.
 */
export class Text {
  #undo = [];
  #redo = [];
  #lastEdit = { kind: '', time: 0 };

  constructor() {
    this.row = 0;
    this.at = 0;
    this.anchor = null; // Where the selection started, as { row, at }. It ends at the cursor.
    this.width = 40;
    this.lines = [''];
  }

  get text() {
    return this.lines.join('\n');
  }

  /** Starts over with other lines. The cursor stays as near as it can. */
  reset(lines) {
    this.#undo = [];
    this.#redo = [];
    this.#lastEdit = { kind: '', time: 0 };
    this.lines = lines;
    this.anchor = null;
    this.#place(this.row, this.at);
  }

  /** Runs after every change. */
  changed() {}

  act({ do: what, by, dir, select }) {
    if (what === 'move') this.#move(by, dir, select);
    else if (what === 'erase') this.#erase(by, dir);
    else if (what === 'undo') this.#restore(this.#undo, this.#redo);
    else if (what === 'redo') this.#restore(this.#redo, this.#undo);
    else if (what === 'all') {
      this.anchor = { row: 0, at: 0 };
      this.#place(Infinity, Infinity);
    } else if (what === 'cut' && this.selectedText) {
      this.#edit('cut');
      this.#removeSelected();
    }
  }

  /** The selection as [start, end], or null. */
  get selected() {
    const { anchor, row, at } = this;
    if (!anchor || (anchor.row === row && anchor.at === at)) return null;
    const cursor = { row, at };
    return anchor.row < row || (anchor.row === row && anchor.at < at) ? [anchor, cursor] : [cursor, anchor];
  }

  get selectedText() {
    const range = this.selected;
    if (!range) return '';
    const [from, to] = range;
    const lines = this.lines.slice(from.row, to.row + 1);
    lines[lines.length - 1] = lines.at(-1).slice(0, to.at);
    lines[0] = lines[0].slice(from.at);
    return lines.join('\n');
  }

  #removeSelected() {
    const range = this.selected;
    this.anchor = null;
    if (!range) return false;
    const [from, to] = range;
    this.lines.splice(from.row, to.row - from.row + 1, this.lines[from.row].slice(0, from.at) + this.lines[to.row].slice(to.at));
    this.row = from.row;
    this.at = from.at;
    return true;
  }

  #snapshot() {
    return { lines: [...this.lines], row: this.row, at: this.at };
  }

  /** Remembers the text before a change. Quick changes of the same kind are undone together. */
  #edit(kind) {
    const now = Date.now();
    if (kind !== this.#lastEdit.kind || now - this.#lastEdit.time > 1000 || kind === 'paste' || this.selected) {
      this.#undo.push(this.#snapshot());
      if (this.#undo.length > UNDO_STEPS) this.#undo.shift();
    }
    this.#lastEdit = { kind, time: now };
    this.#redo = [];
    this.changed();
  }

  #restore(from, to) {
    const before = from.pop();
    if (!before) return;
    to.push(this.#snapshot());
    Object.assign(this, before, { anchor: null });
    this.#lastEdit = { kind: '', time: 0 };
    this.changed();
  }

  insert(text, kind) {
    if (!text) return;
    this.#edit(kind);
    this.#removeSelected();
    const line = this.lines[this.row];
    const added = (line.slice(0, this.at) + text).split('\n');
    const rest = line.slice(this.at);
    // "[] " at the start of a line is a quick way to write a task.
    if (kind === 'type' && text === ' ' && /^\s*\[\] $/.test(added[0])) added[0] = added[0].replace('[] ', '- [ ] ');
    this.lines.splice(this.row, 1, ...added.slice(0, -1), added.at(-1) + rest);
    this.row += added.length - 1;
    this.at = added.at(-1).length;
  }

  /** Enter continues a list, and ends it on an empty item. */
  newLine() {
    const line = this.lines[this.row];
    const item = /^(\s*[-*] )(\[[ xX]\] )?/.exec(line);
    if (!this.selected && item && line.trim() === item[0].trim() && this.at === line.length) {
      this.#edit('line');
      this.lines[this.row] = '';
      this.at = 0;
      return;
    }
    const start = !this.selected && item && this.at >= item[0].length ? item[1] + (item[2] ? '[ ] ' : '') : '';
    this.insert(`\n${start}`, 'line');
  }

  #erase(by, dir) {
    if (this.selected) {
      this.#edit('cut');
      this.#removeSelected();
      return;
    }
    this.anchor = null;
    const { row, at } = this;
    const line = this.lines[row];
    const edge = dir < 0 ? at === 0 : at === line.length;
    if (edge && (dir < 0 ? row === 0 : row === this.lines.length - 1)) return;
    this.#edit(`erase ${by} ${dir}`);
    if (edge) {
      // Joins the line with the one before or after.
      const first = dir < 0 ? row - 1 : row;
      this.row = first;
      this.at = this.lines[first].length;
      this.lines.splice(first, 2, this.lines[first] + this.lines[first + 1]);
      return;
    }
    const [from, to] = [at, reach(line, at, by, dir)].sort((a, b) => a - b);
    this.lines[row] = line.slice(0, from) + line.slice(to);
    this.at = from;
  }

  #place(row, at) {
    this.row = Math.max(0, Math.min(this.lines.length - 1, row));
    const line = this.lines[this.row];
    this.at = Math.max(0, Math.min(line.length, at));
    // Never inside a character made of several parts.
    if (this.at < line.length) this.at = step(line, step(line, this.at, 1), -1);
  }

  #move(by, dir, select) {
    this.#lastEdit = { kind: '', time: 0 };
    const range = this.selected;
    if (select) this.anchor ??= { row: this.row, at: this.at };
    else this.anchor = null;
    if (!select && range && by === 'char') {
      // The arrow goes to that side of what was selected.
      const { row, at } = range[dir < 0 ? 0 : 1];
      this.#place(row, at);
      return;
    }
    const line = this.lines[this.row];
    if (by === 'text') this.#place(dir * Infinity, dir * Infinity);
    else if (by === 'row' || by === 'page') {
      const rows = wrapLines(this.lines, this.width);
      const i = cursorRow(rows, this);
      const column = widthOf(line.slice(rows[i].start, this.at));
      const to = rows[Math.max(0, Math.min(rows.length - 1, i + dir * (by === 'page' ? 10 : 1)))];
      if (to !== rows[i]) this.#place(to.line, columnAt(this.lines[to.line], to, column));
    } else if (by !== 'line' && this.at === (dir < 0 ? 0 : line.length)) {
      const row = this.row + dir;
      if (row >= 0 && row < this.lines.length) this.#place(row, dir < 0 ? Infinity : 0);
    } else this.at = reach(line, this.at, by, dir);
  }

  /** Puts the cursor in a place of a line, or ticks the task if that's its box. Without a line, goes to the end. */
  point(line, at) {
    this.#lastEdit = { kind: '', time: 0 };
    this.anchor = null;
    if (line === undefined) {
      this.#place(Infinity, Infinity);
      return;
    }
    const text = this.lines[line];
    if (text === undefined) return;
    const task = TASK.exec(text);
    if (task && at >= task[1].length && at < task[0].length) {
      this.#edit('tick');
      const done = task[2] !== ' ';
      this.lines[line] = `${task[1]}[${done ? ' ' : 'x'}]${text.slice(task[0].length)}`;
    } else this.#place(line, at);
  }
}

/** Where a move inside a line ends. */
function reach(line, at, by, dir) {
  if (by === 'line') return dir < 0 ? 0 : line.length;
  return by === 'word' ? wordStep(line, at, dir) : step(line, at, dir);
}
