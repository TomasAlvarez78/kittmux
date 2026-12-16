import { readText, stampOf } from '../../system/files.js';
import { wrap } from '../markdown.js';
import { Viewer, drawProgress } from '../viewer.js';

/** The plan of a session, or a choice of them. */
export class Plan {
  #chosen = null;

  constructor(pane, shared) {
    this.pane = pane;
    this.shared = shared;
    this.viewer = new Viewer();
    this.plans = [];
    this.refresh();
  }

  refresh() {
    this.pane?.follow();
    const { agent, conversation, exact, cwd, since } = this.pane ?? {};
    const before = `${this.file} ${this.stamp} ${this.plans.length} ${this.note}`;
    const { plans, note = '' } = agent?.plans && conversation
      ? agent.plans({ conversation, exact, cwd, since, shared: this.shared }) : { plans: [] };
    this.plans = plans;
    this.note = note;
    // The newest, unless the user picked another one.
    this.index = Math.max(0, plans.findIndex((p) => p.file === this.#chosen));
    const plan = plans[this.index];
    if (!plan) this.file = null;
    else if (plan.file !== this.file || stampOf(plan.file) !== this.stamp) {
      this.file = plan.file;
      const { text, error, stamp } = readText(plan.file);
      this.stamp = stamp;
      this.error = error;
      this.viewer.show(`${conversation} ${plan.file}`, text, true);
    }
    return before !== `${this.file} ${this.stamp} ${this.plans.length} ${this.note}`;
  }

  get document() {
    return this.file && !this.error ? this.viewer : null;
  }

  key(name) {
    const by = { left: -1, h: -1, right: 1, l: 1 }[name];
    if (by) this.step(by);
    else this.document?.key(name);
  }

  step(by) {
    const n = this.plans.length;
    if (n < 2) return;
    this.#chosen = this.plans[(this.index + by + n) % n].file;
    this.refresh();
  }

  wheel(lines) {
    this.document?.scrollBy(lines);
  }

  get hint() {
    return `↑↓ scroll${this.plans.length > 1 ? ' · ←→ other plans' : ''} · Esc session`;
  }

  draw(grid, t, { x, y, w, h }) {
    const { agent } = this.pane ?? {};
    if (!this.file) {
      const lines = !agent ? ['This isn\'t an AI session.']
        : !agent.plans ? [`kittmux can't show ${agent.name} plans yet.`]
          : ['No plan in this session yet.', `It appears here when ${agent.name}`, 'writes one.'];
      lines.slice(0, h).forEach((line, i) => grid.text(x, y + i, line, t.dim, w));
      return;
    }
    const { changed } = this.plans[this.index];
    const date = new Date(changed);
    const today = date.toDateString() === new Date().toDateString();
    const time = date.toLocaleString([], today ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' });
    grid.text(x, y, agent.name, t.strong, w);
    if (h < 2) return;
    let row = y + 1;
    grid.text(x, row, `Changed ${time}`, t.dim, w);
    const choice = `‹ ${this.index + 1} of ${this.plans.length} ›`;
    if (this.plans.length > 1 && w >= choice.length) {
      const at = x + w - choice.length;
      grid.text(at, row, choice, t.accent);
      grid.area(at, row, 3, 1, { type: 'panel', plan: -1 });
      grid.area(at + 3, row, choice.length - 3, 1, { type: 'panel', plan: 1 });
    }
    const note = this.note ? wrap([[this.note, 'text']], w) : [];
    if (note.length <= h - 6) {
      for (const { spans } of note) grid.text(x, ++row, spans.map(([s]) => s).join(''), t.note, w);
    }
    const inner = { x, y: row + 2, w, h: y + h - row - 2 };
    if (inner.h < 1) return;
    if (this.error) grid.text(x, inner.y, this.error, t.error, w);
    else {
      this.viewer.draw(grid, t, inner);
      drawProgress(grid, t, this.viewer, { x, y, w });
      grid.area(inner.x, inner.y, inner.w, inner.h, { type: 'panel', viewer: this.viewer, inner });
    }
  }
}
