import { agents } from '../../agents/index.js';
import { DailyTotals, calendar, lastDays, showAmount } from '../../agents/shared/totals.js';
import { locateTool } from '../../system/tools.js';
import { fit } from '../render.js';

const USAGE_EVERY = 5 * 60_000;

/** How much of each installed tool's limit is used. Reads only while it's on screen. */
export class Usage {
  #reading = false;

  constructor(onChange, store) {
    this.onChange = onChange;
    this.history = new DailyTotals(store);
    this.chosen = null; // The day clicked in a graph, as { agent, day }.
    this.tools = [];
    this.read = 0;
    this.scroll = 0;
  }

  refresh() {
    if (Date.now() - this.read >= USAGE_EVERY) this.update();
    return false;
  }

  /** Reads all tools at once. Old figures stay until new ones arrive. */
  async update(minAge = 0) {
    if (this.#reading || Date.now() - this.read < minAge) return;
    this.#reading = true;
    this.read = Date.now();
    const old = new Map(this.tools.map((tool) => [tool.agent, tool]));
    this.tools = agents.filter((a) => a.usage && locateTool(a.command))
      .map((agent) => old.get(agent) ?? { agent, groups: [], problem: '', dailyProblem: '' });
    const limits = async (tool) => {
      try {
        tool.groups = await tool.agent.usage();
        tool.problem = '';
      } catch (error) {
        tool.problem = error.message === 'no answer' ? 'Didn\'t answer in time' : 'Couldn\'t read usage';
      }
      tool.done = true;
      this.onChange();
    };
    const daily = async (tool) => {
      try {
        this.history.add(tool.agent.id, await tool.agent.daily());
        tool.dailyProblem = '';
      } catch {
        tool.dailyProblem = 'Couldn\'t read daily use';
      }
      this.onChange();
    };
    await Promise.all(this.tools.flatMap((tool) => [daily(tool), limits(tool)]));
    this.#reading = false;
    this.onChange();
  }

  key(name) {
    if (name === 'r') this.update();
    else if (name === 'up' || name === 'k') this.scroll--;
    else if (name === 'down' || name === 'j') this.scroll++;
  }

  wheel(lines) {
    this.scroll += lines;
  }

  get hint() {
    return `${this.#reading ? 'Reading…' : 'r read again'} · ↑↓ scroll · Esc session`;
  }

  draw(grid, t, { x, y, w, h }) {
    const lines = [];
    const add = (...parts) => lines.push(parts);
    const labels = Math.min(12, Math.floor(w / 3));
    for (const { agent, groups, problem, done } of this.tools) {
      if (!groups.length) add([agent.name, t.strong]);
      for (const { name, rows } of groups) {
        if (lines.length && lines.at(-1).length) add();
        add([name, t.strong]);
        for (const { label, used, resets, text } of rows) {
          const start = [fit(label, labels - 1).padEnd(labels), t.dim];
          if (text !== undefined) {
            add(start, [text, t.text]);
            continue;
          }
          const size = Math.max(4, Math.min(30, w - labels - 10));
          const full = used > 0 ? Math.max(1, Math.round(used * size)) : 0;
          const style = used >= 0.9 ? t.waiting : used >= 0.7 ? t.working : t.done;
          add(start, ['█'.repeat(full), style], ['░'.repeat(size - full), t.dim], [`${Math.round(used * 100)}% used`.padStart(10), t.text]);
          const note = resets ? `resets ${resets}` : used === 0 ? 'full quota available' : '';
          if (note) add([' '.repeat(labels), t.dim], [note, t.dim]);
        }
      }
      if (problem) add([`${problem}${groups.length ? '; these are older figures' : ''}`, t.error]);
      else if (!done) add(['Reading…', t.dim]);
      add();
    }
    if (!this.tools.length) add(['No AI tools found', t.dim]);
    else {
      add(['DAILY ACTIVITY', t.dim]);
      for (const tool of this.tools) {
        this.#graph(tool, t, w, add);
        add();
      }
    }
    if (this.tools.length && this.read) add([`Read at ${new Date(this.read).toLocaleTimeString([], { timeStyle: 'short' })}`, t.dim]);
    this.scroll = Math.max(0, Math.min(this.scroll, lines.length - h));
    lines.slice(this.scroll, this.scroll + h).forEach((parts, i) => {
      let at = x;
      for (const [text, style, target] of parts) {
        const from = at;
        at = grid.text(at, y + i, text, style, Math.max(0, x + w - at));
        if (target) grid.area(from, y + i, at - from, 1, { type: 'panel', day: target });
      }
    });
  }

  /** Shows the amount of a day, or stops showing it. */
  choose(day) {
    this.chosen = this.#isChosen(day) ? null : day;
  }

  #isChosen({ agent, day }) {
    return this.chosen?.agent === agent && this.chosen.day === day;
  }

  /** One tool's use per day: a row for each weekday and a column for each week. */
  #graph({ agent, dailyProblem }, t, w, add) {
    const { unit } = agent;
    const days = this.history.days(agent.id);
    add([agent.name, t.strong], [` · ${unit}`, t.dim]);
    if (dailyProblem) add([dailyProblem, t.error]);
    if (!Object.keys(days).length) {
      if (!dailyProblem) add([this.#reading ? 'Reading…' : 'Nothing recorded on this computer yet', t.dim]);
      return;
    }
    const { weeks, months } = calendar(days, Math.max(1, Math.min(53, Math.floor((w - 4) / 2))));
    let header = '';
    for (const [column, name] of months) header = header.padEnd(column * 2) + name;
    add(['    ', t.dim], [header, t.dim]);
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((name, d) => {
      add([`${name} `, t.dim], ...weeks.map((week) => {
        const { day, level } = week[d];
        if (level === null) return ['  ', t.text];
        const target = { agent, day };
        const style = level ? t.shades[level - 1] : t.dim;
        return [`${level ? '■' : '·'} `, this.#isChosen(target) ? `${style};7` : style, target];
      }));
    });
    const amount = (n) => showAmount(n, unit);
    add([`Today ${amount(lastDays(days, 1))} · 7 days ${amount(lastDays(days, 7))}`, t.text]);
    if (this.chosen?.agent === agent) {
      const { day } = this.chosen;
      const date = new Date(`${day}T12:00`).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });
      add([`${date}: `, t.strong], [`${amount(days[day] ?? 0)} ${unit}`, t.strongAccent]);
    } else add(['Less · ', t.dim], ...t.shades.map((style) => ['■ ', style]), ['More', t.dim]);
  }
}
