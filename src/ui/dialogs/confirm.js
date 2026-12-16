import { keyName } from '../../terminal/input.js';
import { textWidth } from '../render.js';
import { box } from './box.js';

export class Confirm {
  constructor(question, onYes) {
    this.question = question;
    this.onYes = onYes;
  }

  input(token) {
    const key = token.type === 'key' ? keyName(token.raw).toLowerCase() : '';
    if (key === 'y') this.onYes();
    return ['y', 'n', 'esc', 'ctrl+c', 'q'].includes(key);
  }

  click(yes) {
    if (yes) this.onYes();
    return true;
  }

  draw(grid, t) {
    const { x, y, w } = box(grid, t, 'Are you sure?', textWidth(this.question) + 6, 6);
    grid.text(x, y + 1, this.question, t.text, w);
    for (const [label, at, value] of [[' Yes (y) ', 0, true], [' No (n) ', 12, false]]) {
      grid.text(x + at, y + 3, label, t.strongAccent, w - at);
      grid.area(x + at, y + 3, label.length, 1, { type: 'dialog', value });
    }
  }
}
