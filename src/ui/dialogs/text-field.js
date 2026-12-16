import { editAction } from '../../terminal/editing-keys.js';
import { Line } from '../line.js';
import { fit, textWidth } from '../render.js';

/** One line of editable text. */
export class TextField extends Line {
  input(token) {
    if (token.type === 'paste') this.#type(token.text.split(/[\r\n]/)[0]);
    if (token.type !== 'key') return;
    const action = editAction(token);
    if (action) this.act(action);
    else this.#type(token.raw);
  }

  #type(text) {
    if (!/\p{Cc}/u.test(text)) this.insert(text); // Ignores other control keys.
  }

  draw(grid, t, x, y, w) {
    const before = fit(this.value.slice(0, this.at), w - 3, true);
    const at = grid.text(x, y, `❯ ${before}`, t.text, w);
    grid.text(at, y, this.value.slice(this.at), t.text, Math.max(0, x + w - at));
    grid.cursor = { x: x + 2 + textWidth(before), y };
  }
}
