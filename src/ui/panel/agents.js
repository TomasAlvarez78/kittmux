import { tidy } from '../../system/text.js';
import { fit } from '../render.js';
import { STATUS, ago } from '../sidebar/index.js';

// How each subagent looks, after the statuses of sessions.
const LOOK = {
  running: { ...STATUS.working, label: 'running' },
  done: STATUS.done,
  stopped: { ...STATUS.idle, label: 'stopped' },
};

/** The subagents a session started, newest first. Only to look at: kittmux never tells them anything. */
export class Agents {
  #seen = '';

  constructor(pane) {
    this.pane = pane;
    this.agents = [];
    this.error = '';
    this.first = 0; // The first one on screen.
    this.height = 1; // How many fit, from the last time it was drawn.
    this.refresh();
  }

  refresh() {
    const { pane } = this;
    if (!pane?.agent?.subagents || !pane.conversation) return false;
    pane.follow();
    const { agents, error } = pane.agent.subagents({ conversation: pane.conversation, cwd: pane.cwd });
    const seen = `${error} ${agents.map((a) => `${a.id}:${a.status}:${a.changed}`).join(' ')}`;
    if (seen === this.#seen) return false;
    this.agents = agents;
    this.error = error;
    this.#seen = seen;
    this.#scroll(0);
    return true;
  }

  #scroll(by) {
    this.first = Math.max(0, Math.min(this.agents.length - this.height, this.first + by));
  }

  key(name) {
    const page = Math.max(1, this.height - 1);
    const by = { up: -1, k: -1, down: 1, j: 1, pageup: -page, pagedown: page, home: -Infinity, g: -Infinity, end: Infinity, G: Infinity }[name];
    if (by) this.#scroll(by === Infinity ? this.agents.length : by === -Infinity ? -this.agents.length : by);
  }

  wheel(lines) {
    this.#scroll(Math.sign(lines) * -1);
  }

  get hint() {
    return this.agents.length > this.height ? '↑↓ scroll · Esc session' : 'Esc session';
  }

  draw(grid, t, { x, y, w, h }) {
    const { agent } = this.pane ?? {};
    const say = (lines, style = t.dim) => lines.slice(0, h).forEach((line, i) => grid.text(x, y + i, line, style, w));
    if (!agent) return say(['Open an AI session to see', 'the subagents it starts.']);
    if (!agent.subagents) return say([`Not available for ${agent.name}`]);
    if (this.error) return say([this.error], t.error);
    if (!this.agents.length) return say(['No subagents in this session yet.', `They appear here when ${agent.name}`, 'starts one.']);
    const running = this.agents.filter((a) => a.status === 'running').length;
    grid.text(x, y, `${this.agents.length} subagent${this.agents.length === 1 ? '' : 's'}${running ? `, ${running} running` : ''}`, t.strong, w);
    // Two rows each, under a gap.
    this.height = Math.max(1, Math.floor((h - 2) / 2));
    this.#scroll(0);
    const now = Date.now();
    for (let i = 0; i < Math.min(this.height, this.agents.length - this.first); i++) {
      const { type, description, status, changed } = this.agents[this.first + i];
      const look = LOOK[status];
      const row = y + 2 + i * 2;
      if (row >= y + h) break;
      const time = ago(changed, now);
      const end = x + w - time.length - 1;
      const at = grid.text(x, row, `${look.icon} `, t[look.style] ?? t.dim, w);
      grid.text(at, row, fit(type, Math.max(0, end - at)), t.text, Math.max(0, end - at));
      if (end > at) grid.text(end + 1, row, time, t.dim);
      if (row + 1 < y + h) grid.text(x + 2, row + 1, fit(`${look.label}${description ? ` · ${tidy(description)}` : ''}`, w - 2), t.dim, w - 2);
    }
  }
}
