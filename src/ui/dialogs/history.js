import path from 'node:path';
import { keyName } from '../../terminal/input.js';
import { fit, textWidth } from '../render.js';
import { ago } from '../sidebar/index.js';
import { box } from './box.js';
import { PlaceStep } from './place.js';
import { TextField } from './text-field.js';

/**
 * Recent conversations of every tool. `items` is [{ agent, id, title, cwd, time, busy }], newest
 * first. Typing searches. `onDone(item, dir)` resumes one; `isHere(item)` says it's already open
 * in kittmux, so there's no need to ask where it goes.
 */
export class HistoryList {
  constructor({ items, cwd, places = null, dir = 'row', isHere, onDone }) {
    this.items = items;
    this.cwd = cwd;
    this.place = places && new PlaceStep(places, dir);
    this.isHere = isHere;
    this.onDone = onDone;
    this.search = new TextField('');
    this.onlyHere = false;
    this.step = 'list';
    this.index = 0;
    this.error = '';
  }

  get shown() {
    const words = this.search.value.toLowerCase().split(/\s+/).filter(Boolean);
    return this.items.filter((c) => {
      const text = `${c.agent.name} ${c.title} ${c.cwd}`.toLowerCase();
      return (!this.onlyHere || c.cwd === this.cwd) && words.every((word) => text.includes(word));
    });
  }

  input(token) {
    this.error = '';
    const key = token.type === 'key' ? keyName(token.raw) : '';
    if (key === 'ctrl+c') return true;
    if (this.step === 'place') {
      if (key === 'esc') this.step = 'list';
      else if (this.place.key(key)) return this.#finish();
      return false;
    }
    const n = this.shown.length;
    if (key === 'esc') return true;
    if (key === 'enter') return this.#choose();
    if (key === 'up') this.index = Math.max(0, this.index - 1);
    else if (key === 'down') this.index = Math.max(0, Math.min(n - 1, this.index + 1));
    else if (key === 'pageup') this.index = Math.max(0, this.index - 10);
    else if (key === 'pagedown') this.index = Math.max(0, Math.min(n - 1, this.index + 10));
    else {
      if (key === 'tab') this.onlyHere = !this.onlyHere;
      else this.search.input(token);
      this.index = 0;
    }
    return false;
  }

  click(value) {
    this.error = '';
    if (this.step === 'place') return this.place.choose(value) && this.#finish();
    this.index = value;
    return this.#choose();
  }

  #choose() {
    const item = this.shown[this.index];
    if (!item) return false;
    if (this.isHere(item)) return this.#finish();
    if (item.busy) this.error = 'It\'s open in another window. Close it there first';
    else if (!this.place) return this.#finish();
    else this.step = 'place';
    return false;
  }

  #finish() {
    this.onDone(this.shown[this.index], this.place?.dir ?? null);
    return true;
  }

  draw(grid, t) {
    const items = this.shown;
    if (this.step === 'place') {
      this.place.draw(grid, t, items[this.index].agent.name);
      return;
    }
    const { x, y, w, h } = box(grid, t, 'Recent conversations', 90, 24);
    this.search.draw(grid, t, x, y, w);
    const room = Math.max(1, h - 4);
    const first = Math.max(0, Math.min(this.index - Math.floor(room / 2), items.length - room));
    const now = Date.now();
    items.slice(first, first + room).forEach((c, i) => {
      const on = first + i === this.index;
      const row = y + 2 + i;
      const end = c.busy && !this.isHere(c) ? `open · ${ago(c.time, now)}` : ago(c.time, now);
      const place = w >= 60 ? fit(path.basename(c.cwd) || c.cwd, 16) : '';
      const endAt = x + w - textWidth(end);
      const placeAt = x + w - 12 - textWidth(place) - 1;
      const at = grid.text(x, row, `${on ? '❯' : ' '} ${c.agent.name.padEnd(13)}`, on ? t.strongAccent : t.dim, w);
      grid.text(at, row, c.title, on ? t.strong : t.text, Math.max(0, (place ? placeAt : endAt) - at - 1));
      grid.text(placeAt, row, place, t.dim);
      grid.text(endAt, row, end, t.dim);
      grid.area(x, row, w, 1, { type: 'dialog', value: first + i });
    });
    if (!items.length) grid.text(x + 2, y + 2, this.items.length ? 'Nothing matches' : 'No conversations on this computer yet', t.dim, w - 2);
    const hint = `Type to search · Enter to resume · Tab: ${this.onlyHere ? 'all folders' : 'this folder only'} · Esc`;
    if (h >= 4) grid.text(x, y + h - 1, this.error || hint, this.error ? t.error : t.dim, w);
  }
}
