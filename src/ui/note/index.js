import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { drawCat, meow } from '../cats.js';
import { editAction } from '../../terminal/editing-keys.js';
import { characters, step, wordStep } from '../line.js';
import { readText, stampOf } from '../../system/files.js';
import { fit, textWidth } from '../render.js';

const SAVE_AFTER = 1000;
const UNDO_STEPS = 200;
const MAX_SIZE = 200 * 1024; // Every key lays out the whole text again.
const TASK = /^(\s*[-*] )\[([ xX])\]/;

/** The project's to-do file: the one it has, whatever its capitals, or TODO.md. */
function todoFile(folder) {
  let names = [];
  try {
    names = fs.readdirSync(folder);
  } catch { /* Saving will explain it. */ }
  return path.join(folder, names.find((n) => n === 'TODO.md') ?? names.find((n) => n.toLowerCase() === 'todo.md') ?? 'TODO.md');
}

/**
 * A folder's to-do: a small text editor that saves itself. `row` and `at` are the cursor's line
 * and its place in it. If the file changes while there's unsaved text, the user is asked.
 */
export class Note {
  #timer = null;
  #undo = [];
  #redo = [];
  #lastEdit = { kind: '', time: 0 };
  #follow = true; // Whether the cursor has to be in view.
  #width = 40;
  #rows = [];

  constructor(folder, onChange) {
    this.folder = folder;
    this.onChange = onChange;
    this.row = 0;
    this.at = 0;
    this.anchor = null; // Where the selection started, as { row, at }. It ends at the cursor.
    this.scroll = 0;
    this.dirty = false;
    this.conflict = false;
    this.problem = ''; // Why it couldn't be saved.
    this.error = ''; // Why it can't be shown.
    this.lines = [''];
    this.#load();
  }

  get text() {
    return this.lines.join('\n');
  }

  #load() {
    this.file = todoFile(this.folder);
    this.stamp = stampOf(this.file);
    this.dirty = false;
    this.conflict = false;
    this.problem = '';
    this.error = '';
    this.#undo = [];
    this.#redo = [];
    this.eol = '\n';
    this.bom = '';
    let text = '';
    if (this.stamp) {
      const read = readText(this.file);
      ({ text, error: this.error, stamp: this.stamp } = read);
      if (!this.error && text.length > MAX_SIZE) this.error = 'This file is too long to edit here';
      if (!this.error) {
        // Anything that wouldn't be written back the same is left alone.
        let data = Buffer.alloc(0);
        try {
          data = fs.readFileSync(this.file);
        } catch { /* Just deleted. The next look at it will notice. */ }
        if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) this.bom = '﻿';
        if (!Buffer.from(this.bom + text).equals(data)) this.error = 'This file isn\'t UTF-8 text, so it can\'t be edited here';
      }
    }
    if (text.includes('\r\n')) this.eol = '\r\n';
    this.lines = text.split(/\r?\n/);
    this.anchor = null;
    this.#place(this.row, this.at);
  }

  /** Picks up changes made by others. Returns whether something changed. */
  refresh() {
    if (this.conflict) return false;
    const file = this.stamp ? this.file : todoFile(this.folder);
    if (file === this.file && stampOf(file) === this.stamp) return false;
    if (this.dirty) this.conflict = true;
    else this.#load();
    return true;
  }

  save() {
    clearTimeout(this.#timer);
    this.#timer = null;
    if (!this.dirty || this.conflict) return;
    if (stampOf(this.file) !== this.stamp) {
      this.conflict = true;
      return;
    }
    if (!this.stamp && !this.text.trim()) return; // Nothing worth creating a file for.
    try {
      // 'wx' makes sure a new file doesn't replace one made just now.
      fs.writeFileSync(this.file, this.bom + this.lines.join(this.eol), { flag: this.stamp ? 'w' : 'wx' });
      this.stamp = stampOf(this.file);
      this.dirty = false;
      this.problem = '';
    } catch (error) {
      if (error.code === 'EEXIST') this.conflict = true;
      else this.problem = `Couldn't save: ${error.code === 'ENOENT' ? 'the folder is gone' : error.code}`;
    }
  }

  /** Saves when kittmux is closing. Text that can't go in the file goes to `folder`. Returns what to tell the user, or null. */
  finish(folder) {
    this.save();
    if (!this.dirty || !this.text.trim()) return null;
    const file = path.join(folder, `unsaved-todo-${randomUUID().slice(0, 8)}.md`);
    try {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(file, this.text, { mode: 0o600, flag: 'wx' });
    } catch (error) {
      // Nowhere to put it, so at least it's on screen to copy.
      return `The to-do of ${this.folder} couldn't be saved (${error.code}). This is its text:\n${this.text}`;
    }
    this.dirty = false;
    return `The to-do of ${this.folder} couldn't be saved there. It's in ${file}`;
  }

  /** Ends a conflict with the text on screen, or with the file's. */
  resolve(mine) {
    if (!this.conflict) return;
    if (mine) {
      this.conflict = false;
      this.file = todoFile(this.folder);
      this.stamp = stampOf(this.file);
      this.dirty = true;
      this.save();
    } else this.#load();
  }

  // ---- Editing ----

  input(token) {
    if (this.error) return;
    const raw = token.type === 'paste' ? token.text : token.raw;
    if (this.conflict) {
      if (raw === '1' || raw === '2') this.resolve(raw === '1');
      return;
    }
    this.#follow = true;
    const action = editAction(token);
    if (token.type === 'paste') this.#insert(raw.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, ''), 'paste');
    else if (action) this.#act(action);
    else if (raw === '\r' || raw === '\n') this.#newLine();
    else if (!/\p{Cc}/u.test(raw)) this.#insert(raw, 'type');
  }

  #act({ do: what, by, dir, select }) {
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
  get #selected() {
    const { anchor, row, at } = this;
    if (!anchor || (anchor.row === row && anchor.at === at)) return null;
    const cursor = { row, at };
    return anchor.row < row || (anchor.row === row && anchor.at < at) ? [anchor, cursor] : [cursor, anchor];
  }

  get selectedText() {
    const range = this.#selected;
    if (!range) return '';
    const [from, to] = range;
    const lines = this.lines.slice(from.row, to.row + 1);
    lines[lines.length - 1] = lines.at(-1).slice(0, to.at);
    lines[0] = lines[0].slice(from.at);
    return lines.join('\n');
  }

  #removeSelected() {
    const range = this.#selected;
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
    if (kind !== this.#lastEdit.kind || now - this.#lastEdit.time > 1000 || kind === 'paste' || this.#selected) {
      this.#undo.push(this.#snapshot());
      if (this.#undo.length > UNDO_STEPS) this.#undo.shift();
    }
    this.#lastEdit = { kind, time: now };
    this.#redo = [];
    this.#changed();
  }

  #changed() {
    this.dirty = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.save();
      this.onChange();
    }, SAVE_AFTER);
  }

  #restore(from, to) {
    const before = from.pop();
    if (!before) return;
    to.push(this.#snapshot());
    Object.assign(this, before, { anchor: null });
    this.#lastEdit = { kind: '', time: 0 };
    this.#changed();
  }

  #insert(text, kind) {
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
  #newLine() {
    const line = this.lines[this.row];
    const item = /^(\s*[-*] )(\[[ xX]\] )?/.exec(line);
    if (!this.#selected && item && line.trim() === item[0].trim() && this.at === line.length) {
      this.#edit('line');
      this.lines[this.row] = '';
      this.at = 0;
      return;
    }
    const start = !this.#selected && item && this.at >= item[0].length ? item[1] + (item[2] ? '[ ] ' : '') : '';
    this.#insert(`\n${start}`, 'line');
  }

  #erase(by, dir) {
    if (this.#selected) {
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
    const range = this.#selected;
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
      const rows = this.#wrap(this.#width);
      const i = this.#cursorRow(rows);
      const column = widthOf(line.slice(rows[i].start, this.at));
      const to = rows[Math.max(0, Math.min(rows.length - 1, i + dir * (by === 'page' ? 10 : 1)))];
      if (to !== rows[i]) this.#place(to.line, columnAt(this.lines[to.line], to, column));
    } else if (by !== 'line' && this.at === (dir < 0 ? 0 : line.length)) {
      const row = this.row + dir;
      if (row >= 0 && row < this.lines.length) this.#place(row, dir < 0 ? Infinity : 0);
    } else this.at = reach(line, this.at, by, dir);
  }

  /** A click puts the cursor there, or ticks the task if it's on its box. */
  click(index, column) {
    if (this.error || this.conflict) return;
    const row = this.#rows[index];
    this.#lastEdit = { kind: '', time: 0 };
    this.anchor = null;
    if (!row) {
      this.#place(Infinity, Infinity);
      return;
    }
    const line = this.lines[row.line];
    if (line === undefined) return;
    const at = columnAt(line, row, column);
    const task = TASK.exec(line);
    if (task && at >= task[1].length && at < task[0].length) {
      this.#edit('tick');
      const done = task[2] !== ' ';
      this.lines[row.line] = `${task[1]}[${done ? ' ' : 'x'}]${line.slice(task[0].length)}`;
    } else this.#place(row.line, at);
  }

  wheel(lines) {
    this.#follow = false;
    this.scroll += lines;
  }

  // ---- Drawing ----

  /** Splits the lines into rows of a width, as [{ line, start, end }], between words if possible. */
  #wrap(width) {
    const rows = [];
    this.lines.forEach((text, line) => {
      if (text.length <= width && /^[ -~]*$/.test(text)) {
        rows.push({ line, start: 0, end: text.length });
        return;
      }
      let start = 0;
      let at = 0;
      let used = 0;
      let space = 0;
      for (const [ch, w] of characters(text)) {
        if (used + w > width && at > start) {
          const end = space > start ? space : at;
          rows.push({ line, start, end });
          used = widthOf(text.slice(end, at));
          start = end;
        }
        used += w;
        at += ch.length;
        if (ch === ' ') space = at;
      }
      rows.push({ line, start, end: text.length });
    });
    return rows;
  }

  #cursorRow(rows) {
    return rows.findLastIndex((r) => r.line === this.row && r.start <= this.at);
  }

  get hint() {
    if (this.conflict) return '1 or 2 to choose · Esc session';
    return 'Saves itself · [] then space: task · Ctrl+Z undo · Esc session';
  }

  get state() {
    if (this.error) return 'Can\'t be edited';
    if (this.problem) return this.problem;
    if (this.dirty) return this.stamp || this.text.trim() ? 'Saving…' : 'New';
    return this.stamp ? 'Saved' : 'New';
  }

  get name() {
    return path.basename(this.file);
  }

  draw(grid, t, { x, y, w, h }, focused) {
    if (this.error) {
      if (h > 0) grid.text(x, y, this.error, t.error, w);
      return;
    }
    let top = y;
    if (this.conflict) {
      const rows = [['Someone else changed this file while you were typing.', t.error],
        ['1 Keep what\'s here', t.strongAccent, true], ['2 Use the changed file', t.strongAccent, false]];
      for (const [text, style, mine] of rows) {
        if (top >= y + h) return;
        grid.text(x, top, text, style, w);
        if (mine !== undefined) grid.area(x, top, w, 1, { type: 'panel', inNote: true, resolve: mine });
        top++;
      }
      top++;
    }
    const room = y + h - top;
    if (room < 1) return;
    const width = this.#width = Math.max(1, w - 1); // The cursor may stand after the last letter.
    const rows = this.#rows = this.#wrap(width);
    const cursor = this.#cursorRow(rows);
    if (this.#follow) this.scroll = Math.min(cursor, Math.max(this.scroll, cursor - room + 1));
    this.scroll = Math.max(0, Math.min(this.scroll, rows.length - room));
    const selected = this.#selected;
    for (let i = 0; i < room; i++) {
      const index = this.scroll + i;
      grid.area(x, top + i, w, 1, { type: 'panel', inNote: true, note: index, x });
      const row = rows[index];
      if (!row) continue;
      const line = this.lines[row.line];
      const done = /[xX]/.test(TASK.exec(line)?.[2] ?? '');
      const style = done ? t.dim : /^#+ /.test(line) ? t.strong : t.text;
      const shown = line.slice(row.start, row.end).replaceAll('\t', ' ');
      grid.text(x, top + i, shown, style, w);
      if (selected && row.line >= selected[0].row && row.line <= selected[1].row) {
        const from = row.line === selected[0].row ? Math.max(0, selected[0].at - row.start) : 0;
        const to = row.line === selected[1].row ? Math.max(0, selected[1].at - row.start) : shown.length;
        const start = x + textWidth(shown.slice(0, from));
        if (to > from) grid.text(start, top + i, shown.slice(from, to), `${style ? `${style};` : ''}7`, x + w - start);
      }
      if (index === cursor && focused && !this.conflict) {
        grid.cursor = { x: x + Math.min(w - 1, textWidth(line.slice(row.start, this.at).replaceAll('\t', ' '))), y: top + i };
      }
    }
    if (!this.stamp && !this.text) grid.text(x, top + (focused ? 1 : 0), fit(meow('Write what\'s left to do in this folder.'), w), t.dim);
    if (!this.stamp && !this.text && room > 5) drawCat(grid, t.accent, { x, y: top, w, h: room }, 'stretching');
  }
}

/** The width of text on screen, where a tab is one space. */
const widthOf = (text) => textWidth(text.replaceAll('\t', ' '));

/** Where a move inside a line ends. */
function reach(line, at, by, dir) {
  if (by === 'line') return dir < 0 ? 0 : line.length;
  return by === 'word' ? wordStep(line, at, dir) : step(line, at, dir);
}

/** The place in a line that's shown in a column of one of its rows. */
function columnAt(line, { start, end }, column) {
  let at = start;
  let used = 0;
  for (const [ch, w] of characters(line.slice(start, end))) {
    if (used + w > column) break;
    used += w;
    at += ch.length;
  }
  // The end of a wrapped row is also the start of the next one, so stay on this one.
  return at === end && end < line.length ? step(line, end, -1) : at;
}
