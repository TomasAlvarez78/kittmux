import path from 'node:path';
import { listFolder, readText, showFolder, stampOf } from './files.js';
import { keyName } from './input.js';
import { fit, textWidth } from './render.js';
import { Viewer } from './viewer.js';

export const TABS = { files: 'Files' };
const CHECK_EVERY = 1000;
const DOUBLE_CLICK = 400;

/** The files below one folder: a tree, or one open file. */
class Files {
  #folders = new Map(); // Open folders: path -> { stamp, listing }.

  constructor(root) {
    this.root = root;
    this.hidden = false;
    this.index = 0;
    this.first = 0;
    this.height = 1;
    this.file = null;
    this.viewer = new Viewer();
    this.#folders.set(root, {});
    this.refresh();
  }

  /** Reads again whatever changed on disk. Returns whether anything did. */
  refresh() {
    let changed = false;
    for (const [folder, seen] of this.#folders) {
      const stamp = stampOf(folder);
      if (seen.listing && seen.stamp === stamp) continue;
      if (!stamp && folder !== this.root) this.#folders.delete(folder);
      else this.#folders.set(folder, { stamp, listing: listFolder(folder) });
      changed = true;
    }
    if (changed) this.#build();
    if (this.file && stampOf(this.file) !== this.stamp) {
      this.#read();
      changed = true;
    }
    return changed;
  }

  #build() {
    const current = this.rows?.[this.index]?.path;
    this.rows = [];
    const add = (folder, depth) => {
      const { folders, files } = this.#folders.get(folder).listing;
      for (const [names, isFolder] of [[folders, true], [files, false]]) {
        for (const name of names) {
          if (name === '.git' || (!this.hidden && name.startsWith('.'))) continue;
          const full = path.join(folder, name);
          const open = isFolder && this.#folders.has(full);
          this.rows.push({ name, path: full, depth, isFolder, open });
          if (open) add(full, depth + 1);
        }
      }
    };
    add(this.root, 0);
    const at = this.rows.findIndex((r) => r.path === current);
    this.index = at >= 0 ? at : Math.max(0, Math.min(this.index, this.rows.length - 1));
  }

  #read() {
    const { text, error, stamp } = readText(this.file);
    this.stamp = stamp;
    this.error = error;
    this.viewer.show(this.file, text, /\.(md|markdown|mdx)$/i.test(this.file));
  }

  /** Opens a file, or opens and closes a folder. */
  open(index) {
    const row = this.rows[index];
    if (!row) return;
    this.index = index;
    if (!row.isFolder) {
      this.file = row.path;
      this.#read();
      return;
    }
    if (row.open) this.#folders.delete(row.path);
    else this.#folders.set(row.path, { stamp: stampOf(row.path), listing: listFolder(row.path) });
    this.#build();
  }

  back() {
    this.file = null;
  }

  get document() {
    return this.file && !this.error ? this.viewer : null;
  }

  key(name) {
    if (this.file) {
      if (['backspace', 'left', 'h'].includes(name)) this.back();
      else this.document?.key(name);
      return;
    }
    const n = this.rows.length;
    const row = this.rows[this.index];
    const page = Math.max(1, this.height - 1);
    const by = {
      up: -1, k: -1, down: 1, j: 1, pageup: -page, pagedown: page, home: -n, g: -n, end: n, G: n,
    }[name];
    if (by) this.index = Math.max(0, Math.min(n - 1, this.index + by));
    else if (name === 'enter') this.open(this.index);
    else if (name === 'right' || name === 'l') {
      if (row && !row.open) this.open(this.index);
    } else if (name === 'left' || name === 'h' || name === 'backspace') {
      if (row?.open) this.open(this.index);
      else if (row?.depth) this.index = this.rows.findLastIndex((r, i) => i < this.index && r.depth < row.depth);
    } else if (name === '.') {
      this.hidden = !this.hidden;
      this.#build();
    }
  }

  wheel(lines) {
    if (this.file) this.document?.scrollBy(lines);
    else this.index = Math.max(0, Math.min(this.rows.length - 1, this.index + Math.sign(lines)));
  }

  get hint() {
    if (this.file) return '↑↓ scroll · ← files · Esc session';
    return `Enter open · . ${this.hidden ? 'hide' : 'show'} hidden · Esc session`;
  }

  draw(grid, t, { x, y, w, h }, focused) {
    if (this.file) {
      const { progress } = this.error ? {} : this.viewer;
      const name = path.relative(this.root, this.file);
      const at = grid.text(x, y, '‹ ', t.accent, w);
      grid.text(at, y, fit(name, w - 7, true), t.strong, w - 2);
      if (progress) grid.text(x + w - progress.length, y, progress, t.dim);
      grid.area(x, y, w, 1, { type: 'panel', back: true });
      if (h < 3) return;
      const inner = { x, y: y + 2, w, h: h - 2 };
      if (this.error) grid.text(x, inner.y, this.error, t.error, w);
      else {
        this.viewer.draw(grid, t, inner);
        grid.area(inner.x, inner.y, inner.w, inner.h, { type: 'panel', viewer: this.viewer, inner });
      }
      return;
    }
    grid.text(x, y, fit(showFolder(this.root), w, true), t.dim);
    this.height = Math.max(1, h - 1);
    this.first = Math.max(this.index - this.height + 1, Math.min(this.first, this.index, Math.max(0, this.rows.length - this.height)));
    if (!this.rows.length) {
      const { error } = this.#folders.get(this.root).listing;
      grid.text(x, y + 1, error || 'Nothing in this folder', error ? t.error : t.dim, w);
    }
    this.rows.slice(this.first, this.first + h - 1).forEach((row, i) => {
      const at = this.first + i;
      const on = at === this.index && focused;
      const mark = row.isFolder ? (row.open ? '▾ ' : '▸ ') : '  ';
      // Deep rows keep room for some of their name.
      const indent = ' '.repeat(Math.min(row.depth * 2, Math.max(0, w - 16)));
      grid.text(x, y + 1 + i, `${indent}${mark}${row.name}${row.isFolder ? '/' : ''}`, on ? `${t.strongAccent};7` : row.isFolder ? t.strong : t.text, w);
      grid.area(x, y + 1 + i, w, 1, { type: 'panel', row: at });
    });
  }
}

/** The panel beside the sessions. It follows the focused one. */
export class Panel {
  #files = new Map(); // One per folder, so each keeps its place.
  #timer = null;
  #lastClick = { time: 0 };

  /** `onChange` asks for a redraw, `onCopy(text)` copies. */
  constructor({ settings, onChange, onCopy }) {
    this.settings = settings;
    this.onChange = onChange;
    this.onCopy = onCopy;
    this.tab = null;
    this.focused = false;
    this.wide = false;
  }

  /** Opens the tab saved last time, without taking the keyboard. */
  restore(tab) {
    if (!Object.hasOwn(TABS, tab ?? '')) return;
    this.show(tab);
    this.focused = false;
  }

  show(tab) {
    this.tab = tab;
    this.focused = true;
    this.#timer ??= setInterval(() => this.view?.refresh?.() && this.onChange(), CHECK_EVERY);
    this.view?.refresh?.();
  }

  close() {
    clearInterval(this.#timer);
    this.#timer = null;
    this.tab = null;
    this.focused = false;
    this.wide = false;
  }

  /** Says which session to show, as { pane, cwd }. */
  follow(target) {
    this.target = target;
  }

  get view() {
    if (this.tab !== 'files' || !this.target) return null;
    const { cwd } = this.target;
    let view = this.#files.get(cwd);
    if (!view) this.#files.set(cwd, view = new Files(cwd));
    return view;
  }

  get viewer() {
    return this.view?.document ?? null;
  }

  /** Handles a key. Esc returns to the session. */
  input(token) {
    if (token.type !== 'key') return;
    const { viewer } = this;
    const name = keyName(token.raw);
    if (name === 'ctrl+c') {
      if (viewer?.selection) this.#copy(viewer);
    } else if (name === 'esc') this.focused = false;
    else if (name === 'tab') {
      const tabs = Object.keys(TABS);
      this.show(tabs[(tabs.indexOf(this.tab) + 1) % tabs.length]);
    } else this.view?.key(name);
  }

  /** Handles a mouse event on the panel. Returns what a drag should do, if one starts. */
  mouse(event, target) {
    if (event.kind === 'wheel') {
      this.view?.wheel(-event.button * this.settings.get('wheelLines'));
      return null;
    }
    if (event.kind !== 'press' || event.button !== 0) return null;
    this.focused = true;
    if (this.viewer) this.viewer.selection = null;
    if (target.close) this.close();
    else if (target.tab) this.show(target.tab);
    else if (target.back) this.view.back();
    else if (target.row !== undefined) this.view.open(target.row);
    else if (target.viewer) return this.#select(event, target);
    return null;
  }

  #select(event, { viewer, inner }) {
    const position = (e) => ({
      x: Math.max(0, Math.min(inner.w - 1, e.x - inner.x)),
      line: Math.max(0, Math.min(viewer.lines.length - 1, viewer.scroll + Math.max(0, Math.min(inner.h - 1, e.y - inner.y)))),
    });
    const anchor = position(event);
    const last = this.#lastClick;
    const double = Date.now() - last.time < DOUBLE_CLICK && last.x === event.x && last.y === event.y;
    this.#lastClick = { time: double ? 0 : Date.now(), x: event.x, y: event.y };
    if (double) {
      if (viewer.selectWord(anchor) && this.settings.get('copyOnSelect')) this.#copy(viewer);
      return null;
    }
    return {
      move: (e) => {
        if (!viewer.selection && e.x === event.x && e.y === event.y) return;
        this.#lastClick = { time: 0 };
        if (e.y < inner.y) viewer.scrollBy(-1);
        else if (e.y >= inner.y + inner.h) viewer.scrollBy(1);
        viewer.select(anchor, position(e));
      },
      end: () => {
        if (viewer.selection && this.settings.get('copyOnSelect')) this.#copy(viewer);
      },
    };
  }

  #copy(viewer) {
    this.onCopy(viewer.selectedText());
  }

  draw(grid, t, { x, y, w, h }, edge) {
    grid.fill(x, y, w, h, t.text);
    grid.area(x, y, w, h, { type: 'panel' });
    if (edge) {
      for (let r = y; r < y + h; r++) grid.set(x, r, '│', this.focused ? t.accent : t.border);
      grid.area(x, y, 1, h, { type: 'panelEdge' });
    }
    let at = x + 2;
    const end = x + w - 1;
    for (const [tab, name] of Object.entries(TABS)) {
      const on = tab === this.tab;
      if (at + textWidth(name) > end - 2) break;
      grid.text(at, y, name, on ? `${t.strongAccent};4` : t.dim);
      grid.area(at - 1, y, textWidth(name) + 2, 1, { type: 'panel', tab });
      at += textWidth(name) + 2;
    }
    grid.text(end - 1, y, '×', t.dim);
    grid.area(end - 2, y, 3, 1, { type: 'panel', close: true });
    const inner = { x: x + 2, y: y + 2, w: Math.max(1, w - 3), h: h - 4 };
    if (inner.h < 1) return;
    this.view?.draw(grid, t, inner, this.focused);
    grid.text(inner.x, y + h - 1, this.view?.hint ?? '', t.dim, inner.w);
  }
}
