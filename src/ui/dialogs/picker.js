import { isFolder } from '../../system/files.js';
import { keyName } from '../../terminal/input.js';
import { box } from './box.js';
import { BROWSER_HEIGHT, FolderField } from './folder-field.js';
import { PlaceStep } from './place.js';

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
