import { isFolder } from '../../system/files.js';
import { cleanName } from '../../system/text.js';
import { keyName } from '../../terminal/input.js';
import { box } from './box.js';
import { BROWSER_HEIGHT, FolderField } from './folder-field.js';
import { TextField } from './text-field.js';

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
