import path from 'node:path';
import { listFolder, readText, showFolder, stampOf } from '../../system/files.js';
import { fit } from '../render.js';
import { Viewer, drawProgress } from '../viewer.js';

// The tag before a file in the Fancy style, by extension: [kind, tag]. The kind names its colour in the theme.
const KINDS = Object.fromEntries([
  ['js', 'js', 'js jsx mjs cjs'], ['ts', 'ts', 'ts tsx'], ['json', '{}', 'json'], ['md', 'md', 'md markdown mdx'],
  ['py', 'py', 'py'], ['yaml', 'ym', 'yaml yml'], ['sh', 'sh', 'sh bash zsh'], ['html', '<>', 'html htm'],
  ['css', 'cs', 'css'], ['image', 'im', 'png jpg jpeg gif svg webp'],
].flatMap(([kind, tag, extensions]) => extensions.split(' ').map((e) => [`.${e}`, [kind, tag]])));
const OTHER = ['other', '··'];

/** The files below one folder: a tree, or one open file. */
export class Files {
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

  draw(grid, t, { x, y, w, h }, focused, fancy) {
    if (this.file) {
      const name = path.relative(this.root, this.file);
      const at = grid.text(x, y, '‹ ', t.accent, w);
      grid.text(at, y, fit(name, w - 7, true), t.strong, w - 2);
      grid.area(x, y, w, 1, { type: 'panel', back: true });
      if (h < 3) return;
      const inner = { x, y: y + 2, w, h: h - 2 };
      if (this.error) grid.text(x, inner.y, this.error, t.error, w);
      else {
        this.viewer.draw(grid, t, inner);
        drawProgress(grid, t, this.viewer, { x, y, w });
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
      const [kind, tag] = row.isFolder ? [] : KINDS[path.extname(row.name).toLowerCase()] ?? OTHER;
      let mark = row.isFolder ? (row.open ? '▾ ' : '▸ ') : '  ';
      // In the Fancy style, a 3-column mark: the tag of a file, and names still line up.
      if (fancy) mark = row.isFolder ? `${mark} ` : `${tag} `;
      // Deep rows keep room for some of their name.
      const indent = ' '.repeat(Math.min(row.depth * 2, Math.max(0, w - 16)));
      grid.text(x, y + 1 + i, `${indent}${mark}${row.name}${row.isFolder ? '/' : ''}`, on ? `${t.strongAccent};7` : row.isFolder ? t.strong : t.text, w);
      // The selected row stays one reversed style, tag and all.
      if (fancy && kind && !on) grid.text(x + indent.length, y + 1 + i, tag, t.files[kind], w - indent.length);
      grid.area(x, y + 1 + i, w, 1, { type: 'panel', row: at });
    });
  }
}
