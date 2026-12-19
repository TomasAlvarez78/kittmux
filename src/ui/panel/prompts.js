import { tidy } from '../../system/text.js';
import { fit } from '../render.js';
import { ago } from '../sidebar/index.js';
import { Viewer, drawProgress } from '../viewer.js';

/** What the user asked in a session's conversation, and one of those with its answer. */
export class Prompts {
  #seen = '';

  constructor(pane) {
    this.pane = pane;
    this.viewer = new Viewer();
    this.prompts = [];
    this.index = 0; // Counts from the oldest, so it stays on the same one when others arrive.
    this.first = 0;
    this.height = 1;
    this.opened = false;
    this.refresh();
  }

  refresh() {
    const { pane } = this;
    if (!pane?.agent?.talk) return false;
    pane.follow();
    pane.talk.refresh(pane);
    const { prompts, hasAnswers } = pane.talk;
    const last = prompts.at(-1);
    const seen = `${prompts.length} ${prompts[0]?.time} ${last?.time} ${last?.answer.length}`;
    if (prompts === this.prompts && seen === this.#seen) return false;
    const another = prompts !== this.prompts;
    if (another) this.opened = false;
    // The newest, unless the user went to another one.
    if (another || (this.index === this.count - 1 && !this.opened)) this.index = Math.max(0, prompts.length - 1);
    this.prompts = prompts;
    this.count = prompts.length;
    this.hasAnswers = hasAnswers;
    this.#seen = seen;
    if (this.opened) this.#show();
    return true;
  }

  #show() {
    const { text, answer } = this.prompts[this.index];
    const asked = text.split('\n').map((l) => `> ${l}`).join('\n');
    const said = this.hasAnswers ? answer || '*No answer yet*' : `*${this.pane.agent.name}'s answers can't be read*`;
    this.viewer.show(this.prompts[this.index], `${asked}\n\n${said}`, true);
  }

  get document() {
    return this.opened ? this.viewer : null;
  }

  open(index) {
    if (!this.prompts[index]) return;
    this.index = index;
    this.opened = true;
    this.#show();
  }

  back() {
    this.opened = false;
  }

  key(name) {
    if (this.opened) {
      if (name === 'backspace') this.back();
      else if (['left', 'h'].includes(name)) this.open(this.index - 1);
      else if (['right', 'l'].includes(name)) this.open(this.index + 1);
      else this.viewer.key(name);
      return;
    }
    const n = this.prompts.length;
    const page = Math.max(1, this.height - 1);
    const by = {
      up: 1, k: 1, down: -1, j: -1, pageup: page, pagedown: -page, home: n, g: n, end: -n, G: -n,
    }[name];
    if (by) this.index = Math.max(0, Math.min(n - 1, this.index + by));
    else if (['enter', 'right', 'l'].includes(name)) this.open(this.index);
  }

  wheel(lines) {
    if (this.opened) this.viewer.scrollBy(lines);
    else this.index = Math.max(0, Math.min(this.prompts.length - 1, this.index - Math.sign(lines)));
  }

  get hint() {
    if (this.opened) return '↑↓ scroll · ←→ older, newer · Backspace list · Esc session';
    return this.prompts.length ? 'Enter open · Esc session' : 'Esc session';
  }

  draw(grid, t, { x, y, w, h }, focused) {
    const now = Date.now();
    const when = ({ time }) => (time ? ago(time, now) : '');
    const n = this.prompts.length;
    if (this.opened) {
      const at = grid.text(x, y, '‹ ', t.accent, w);
      grid.text(at, y, `${this.index + 1} of ${n} · ${when(this.prompts[this.index])}`, t.strong, w - 2);
      grid.area(x, y, w, 1, { type: 'panel', back: true });
      if (h < 3) return;
      const inner = { x, y: y + 2, w, h: h - 2 };
      this.viewer.draw(grid, t, inner);
      drawProgress(grid, t, this.viewer, { x, y, w });
      grid.area(inner.x, inner.y, inner.w, inner.h, { type: 'panel', viewer: this.viewer, inner });
      return;
    }
    if (!n) {
      const { agent } = this.pane ?? {};
      grid.text(x, y, !agent ? 'Open an AI session to see its prompts' : agent.talk ? 'Nothing asked yet' : `Not available for ${agent.name}`, t.dim, w);
      return;
    }
    if (this.shared && !this.pane.exact && this.pane.agent.sharedHint) {
      grid.text(x, y, `Two ${this.pane.agent.name} sessions share this folder, so this is the one used last`, t.note, w);
      y += 2;
      h -= 2;
      if (h < 1) return;
    }
    // The newest goes first.
    this.height = h;
    const chosen = n - 1 - this.index;
    this.first = Math.max(chosen - h + 1, Math.min(this.first, chosen, Math.max(0, n - h)));
    const digits = `${n}`.length;
    for (let i = 0; i < Math.min(h, n - this.first); i++) {
      const index = n - 1 - this.first - i;
      const prompt = this.prompts[index];
      const on = index === this.index && focused;
      const style = on ? `${t.strongAccent};7` : t.text;
      const time = when(prompt);
      const timeAt = x + w - time.length;
      const at = grid.text(x, y + i, `${`${index + 1}`.padStart(digits)}  `, on ? style : t.dim, w);
      grid.text(at, y + i, fit(tidy(prompt.text), Math.max(0, timeAt - at - 1)), style, Math.max(0, timeAt - at - 1));
      if (timeAt > at) grid.text(timeAt, y + i, time, t.dim);
      grid.area(x, y + i, w, 1, { type: 'panel', row: index });
    }
  }
}
