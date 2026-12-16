import path from 'node:path';
import { completeName, isFolder, listFolder, resolveFolder, showFolder, splitTyped } from '../../system/files.js';
import { toolAt } from '../../system/tools.js';
import { keyName } from '../../terminal/input.js';
import { fit } from '../render.js';
import { TextField } from './text-field.js';

const UP = '..';
export const BROWSER_HEIGHT = 17; // Of the box around it.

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
