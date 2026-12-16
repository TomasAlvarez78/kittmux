import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readText, stampOf } from '../../system/files.js';
import { editAction } from '../../terminal/editing-keys.js';
import { drawCat, meow } from '../cats.js';
import { fit, textWidth } from '../render.js';
import { columnAt, cursorRow, wrapLines } from './rows.js';
import { TASK, Text } from './text.js';

const SAVE_AFTER = 1000;
const MAX_SIZE = 200 * 1024; // Every key lays out the whole text again.

/** The project's to-do file: the one it has, whatever its capitals, or TODO.md. */
function todoFile(folder) {
  let names = [];
  try {
    names = fs.readdirSync(folder);
  } catch { /* Saving will explain it. */ }
  return path.join(folder, names.find((n) => n === 'TODO.md') ?? names.find((n) => n.toLowerCase() === 'todo.md') ?? 'TODO.md');
}

/**
 * A folder's to-do: a small text editor that saves itself. If the file changes while there's
 * unsaved text, the user is asked. Editing itself is in text.js.
 */
export class Note extends Text {
  #timer = null;
  #follow = true; // Whether the cursor has to be in view.
  #rows = [];

  constructor(folder, onChange) {
    super();
    this.folder = folder;
    this.onChange = onChange;
    this.scroll = 0;
    this.dirty = false;
    this.conflict = false;
    this.problem = ''; // Why it couldn't be saved.
    this.error = ''; // Why it can't be shown.
    this.#load();
  }

  #load() {
    this.file = todoFile(this.folder);
    this.stamp = stampOf(this.file);
    this.dirty = false;
    this.conflict = false;
    this.problem = '';
    this.error = '';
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
    this.reset(text.split(/\r?\n/));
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
    if (token.type === 'paste') this.insert(raw.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, ''), 'paste');
    else if (action) this.act(action);
    else if (raw === '\r' || raw === '\n') this.newLine();
    else if (!/\p{Cc}/u.test(raw)) this.insert(raw, 'type');
  }

  changed() {
    this.dirty = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.save();
      this.onChange();
    }, SAVE_AFTER);
  }

  /** A click puts the cursor there, or ticks the task if it's on its box. */
  click(index, column) {
    if (this.error || this.conflict) return;
    const row = this.#rows[index];
    const line = this.lines[row?.line];
    this.point(row?.line, line === undefined ? 0 : columnAt(line, row, column));
  }

  wheel(lines) {
    this.#follow = false;
    this.scroll += lines;
  }

  // ---- Drawing ----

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
    const width = this.width = Math.max(1, w - 1); // The cursor may stand after the last letter.
    const rows = this.#rows = wrapLines(this.lines, width);
    const cursor = cursorRow(rows, this);
    if (this.#follow) this.scroll = Math.min(cursor, Math.max(this.scroll, cursor - room + 1));
    this.scroll = Math.max(0, Math.min(this.scroll, rows.length - room));
    const selected = this.selected;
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
