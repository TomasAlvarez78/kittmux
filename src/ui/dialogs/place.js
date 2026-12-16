import { box } from './box.js';

const PLACES = [['row', 'Right', 'side by side'], ['col', 'Below', 'one above the other']];

/** Asks where a new session goes. `room` is { row, col }, which say if there's room beside and below. */
export class PlaceStep {
  constructor(room, dir) {
    this.room = room;
    this.dir = room[dir] ? dir : PLACES.find(([d]) => room[d])[0];
    this.error = '';
  }

  /** Returns true once a place is chosen. */
  key(key) {
    this.error = '';
    if (['up', 'down', 'k', 'j'].includes(key)) {
      const [other] = PLACES.find(([dir]) => dir !== this.dir);
      if (this.room[other]) this.dir = other;
      return false;
    }
    if (key === 'enter') return this.choose(this.dir);
    return key === '1' || key === '2' ? this.choose(PLACES[key - 1][0]) : false;
  }

  choose(dir) {
    if (this.room[dir]) this.dir = dir;
    else this.error = 'This pane is too small for that';
    return this.room[dir];
  }

  draw(grid, t, name) {
    const { x, y, w } = box(grid, t, `${name}: where?`, 46, PLACES.length + 5);
    PLACES.forEach(([dir, label, what], i) => {
      const on = dir === this.dir;
      const room = this.room[dir];
      const row = y + 1 + i;
      grid.area(x, row, w, 1, { type: 'dialog', value: dir });
      const at = grid.text(x, row, `${on ? '❯' : ' '} ${i + 1} ${label}   `, on ? t.strongAccent : room ? t.text : t.dim, w);
      grid.text(at, row, room ? what : 'no room', t.dim, Math.max(0, x + w - at));
    });
    grid.text(x, y + PLACES.length + 2, this.error || 'Enter to choose · Esc to go back', this.error ? t.error : t.dim, w);
  }
}
