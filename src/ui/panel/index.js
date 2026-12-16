import path from 'node:path';
import { History, calendar, lastDays, showAmount } from '../../agents/shared/activity.js';
import { agents } from '../../agents/index.js';
import { listFolder, readText, showFolder, stampOf } from '../../system/files.js';
import { keyName } from '../../terminal/input.js';
import { editAction } from '../../terminal/editing-keys.js';
import { Note } from '../note/index.js';
import { tidy } from '../../system/text.js';
import { SETTINGS } from '../../system/settings.js';
import { locateTool } from '../../system/tools.js';
import { wrap } from '../markdown.js';
import { fit, textWidth } from '../render.js';
import { ago } from '../sidebar.js';
import { Viewer } from '../viewer.js';

export const TABS = { files: 'Files', plan: 'Plan', prompts: 'Prompts', usage: 'Usage' };
const CHECK_EVERY = 1000;
const MIN_VIEW = 4; // Rows for the tab, and for the note under it.
const MIN_NOTE = 3;
const DOUBLE_CLICK = 400;
const USAGE_EVERY = 5 * 60_000;
const USAGE_FRESH = 30_000; // Opening the tab again this soon doesn't read it again.

/** The files below one folder: a tree, or one open file. */
class Files {
  #folders = new Map(); // Open folders: path -> { stamp, listing }.

  constructor(root) {
    this.root = root;
    this.hidden = false;
    this.index = 0;
    this.first = 0;
    this.height = 1;
    this.file = null;
    this.viewer = new Viewer();
    this.#folders.set(root, {});
    this.refresh();
  }

  /** Reads again whatever changed on disk. Returns whether anything did. */
  refresh() {
    let changed = false;
    for (const [folder, seen] of this.#folders) {
      const stamp = stampOf(folder);
      if (seen.listing && seen.stamp === stamp) continue;
      if (!stamp && folder !== this.root) this.#folders.delete(folder);
      else this.#folders.set(folder, { stamp, listing: listFolder(folder) });
      changed = true;
    }
    if (changed) this.#build();
    if (this.file && stampOf(this.file) !== this.stamp) {
      this.#read();
      changed = true;
    }
    return changed;
  }

  #build() {
    const current = this.rows?.[this.index]?.path;
    this.rows = [];
    const add = (folder, depth) => {
      const { folders, files } = this.#folders.get(folder).listing;
      for (const [names, isFolder] of [[folders, true], [files, false]]) {
        for (const name of names) {
          if (name === '.git' || (!this.hidden && name.startsWith('.'))) continue;
          const full = path.join(folder, name);
          const open = isFolder && this.#folders.has(full);
          this.rows.push({ name, path: full, depth, isFolder, open });
          if (open) add(full, depth + 1);
        }
      }
    };
    add(this.root, 0);
    const at = this.rows.findIndex((r) => r.path === current);
    this.index = at >= 0 ? at : Math.max(0, Math.min(this.index, this.rows.length - 1));
  }

  #read() {
    const { text, error, stamp } = readText(this.file);
    this.stamp = stamp;
    this.error = error;
    this.viewer.show(this.file, text, /\.(md|markdown|mdx)$/i.test(this.file));
  }

  /** Opens a file, or opens and closes a folder. */
  open(index) {
    const row = this.rows[index];
    if (!row) return;
    this.index = index;
    if (!row.isFolder) {
      this.file = row.path;
      this.#read();
      return;
    }
    if (row.open) this.#folders.delete(row.path);
    else this.#folders.set(row.path, { stamp: stampOf(row.path), listing: listFolder(row.path) });
    this.#build();
  }

  back() {
    this.file = null;
  }

  get document() {
    return this.file && !this.error ? this.viewer : null;
  }

  key(name) {
    if (this.file) {
      if (['backspace', 'left', 'h'].includes(name)) this.back();
      else this.document?.key(name);
      return;
    }
    const n = this.rows.length;
    const row = this.rows[this.index];
    const page = Math.max(1, this.height - 1);
    const by = {
      up: -1, k: -1, down: 1, j: 1, pageup: -page, pagedown: page, home: -n, g: -n, end: n, G: n,
    }[name];
    if (by) this.index = Math.max(0, Math.min(n - 1, this.index + by));
    else if (name === 'enter') this.open(this.index);
    else if (name === 'right' || name === 'l') {
      if (row && !row.open) this.open(this.index);
    } else if (name === 'left' || name === 'h' || name === 'backspace') {
      if (row?.open) this.open(this.index);
      else if (row?.depth) this.index = this.rows.findLastIndex((r, i) => i < this.index && r.depth < row.depth);
    } else if (name === '.') {
      this.hidden = !this.hidden;
      this.#build();
    }
  }

  wheel(lines) {
    if (this.file) this.document?.scrollBy(lines);
    else this.index = Math.max(0, Math.min(this.rows.length - 1, this.index + Math.sign(lines)));
  }

  get hint() {
    if (this.file) return '↑↓ scroll · ← files · Esc session';
    return `Enter open · . ${this.hidden ? 'hide' : 'show'} hidden · Esc session`;
  }

  draw(grid, t, { x, y, w, h }, focused) {
    if (this.file) {
      const name = path.relative(this.root, this.file);
      const at = grid.text(x, y, '‹ ', t.accent, w);
      grid.text(at, y, fit(name, w - 7, true), t.strong, w - 2);
      grid.area(x, y, w, 1, { type: 'panel', back: true });
      if (h < 3) return;
      const inner = { x, y: y + 2, w, h: h - 2 };
      if (this.error) grid.text(x, inner.y, this.error, t.error, w);
      else {
        this.viewer.draw(grid, t, inner);
        drawProgress(grid, t, this.viewer, { x, y, w });
        grid.area(inner.x, inner.y, inner.w, inner.h, { type: 'panel', viewer: this.viewer, inner });
      }
      return;
    }
    grid.text(x, y, fit(showFolder(this.root), w, true), t.dim);
    this.height = Math.max(1, h - 1);
    this.first = Math.max(this.index - this.height + 1, Math.min(this.first, this.index, Math.max(0, this.rows.length - this.height)));
    if (!this.rows.length) {
      const { error } = this.#folders.get(this.root).listing;
      grid.text(x, y + 1, error || 'Nothing in this folder', error ? t.error : t.dim, w);
    }
    this.rows.slice(this.first, this.first + h - 1).forEach((row, i) => {
      const at = this.first + i;
      const on = at === this.index && focused;
      const mark = row.isFolder ? (row.open ? '▾ ' : '▸ ') : '  ';
      // Deep rows keep room for some of their name.
      const indent = ' '.repeat(Math.min(row.depth * 2, Math.max(0, w - 16)));
      grid.text(x, y + 1 + i, `${indent}${mark}${row.name}${row.isFolder ? '/' : ''}`, on ? `${t.strongAccent};7` : row.isFolder ? t.strong : t.text, w);
      grid.area(x, y + 1 + i, w, 1, { type: 'panel', row: at });
    });
  }
}

/** What the user asked in a session's conversation, and one of those with its answer. */
class Prompts {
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
    const said = this.hasAnswers ? answer || '*No answer yet*' : '*Antigravity\'s answers can\'t be read*';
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

/** How far down a document is, at the end of a title row. */
function drawProgress(grid, t, { progress }, { x, y, w }) {
  if (progress && w > 12) grid.text(x + w - progress.length - 1, y, ` ${progress}`, t.dim);
}

/** The plan of a session, or a choice of them. */
class Plan {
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

/** How much of each installed tool's limit is used. Reads only while it's on screen. */
class Usage {
  #reading = false;

  constructor(onChange, store) {
    this.onChange = onChange;
    this.history = new History(store);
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

/** The panel beside the sessions. It follows the focused one. */
export class Panel {
  #files = new Map(); // One per folder, so each keeps its place.
  #plans = new WeakMap(); // One per session.
  #prompts = new WeakMap(); // One per session.
  #notes = new Map(); // One per folder.
  #lastTab = 'files';
  #noteRows = null; // While its line is being dragged.
  #noteShown = false; // Whether the last frame had it.
  #noteFromSession = false; // Where the keyboard was before the note was opened.
  #usage;
  #timer = null;
  #lastClick = { time: 0 };

  /** `onChange` asks for a redraw, `onCopy(text)` copies. */
  constructor({ settings, store, onChange, onCopy }) {
    this.store = store;
    this.settings = settings;
    this.onChange = onChange;
    this.onCopy = onCopy;
    this.tab = null;
    this.focused = false;
    this.inNote = false; // Which part gets the keys: the note, or the tab above it.
    this.wide = false; // Covers the sessions, until it's left.
    this.visible = true; // Nothing is read while it's hidden.
    this.#usage = new Usage(onChange, store);
  }

  /** The tabs the settings allow. */
  get tabs() {
    return Object.keys(TABS).filter((tab) => tab !== 'usage' || this.settings.get('usageTab'));
  }

  /** Opens the tab saved last time, without taking the keyboard. The timer reads what's needed if it's visible. */
  restore(tab) {
    if (!this.tabs.includes(tab)) return;
    this.#open(tab);
  }

  #open(tab) {
    this.tab = tab;
    this.#timer ??= setInterval(() => this.visible && this.#refresh() && this.onChange(), CHECK_EVERY).unref();
  }

  #refresh() {
    const changed = this.view?.refresh();
    return (this.settings.get('note') && this.note?.refresh()) || changed;
  }

  /** Shows the to-do and gives it the keyboard, or hides it if it's on screen. */
  toggleNote() {
    if (this.tab && this.visible && this.#noteShown) {
      this.#hideNote();
      return;
    }
    const fromSession = !this.focused;
    if (!this.settings.get('note')) this.settings.set('note', true);
    if (!this.tab) this.show(this.tabs.includes(this.#lastTab) ? this.#lastTab : 'files');
    this.#noteFromSession = fromSession;
    this.focused = true;
    this.inNote = true;
    this.note?.refresh();
  }

  #hideNote() {
    this.note?.save();
    if (this.inNote && this.#noteFromSession) this.focused = false;
    this.inNote = false;
    this.settings.set('note', false);
  }

  /** Moves the keyboard between the tab and the note under it. */
  move(direction) {
    if (direction === 'up') this.inNote = false;
    else if (direction === 'down' && this.settings.get('note')) {
      this.inNote = true;
      this.#noteFromSession = false;
    }
  }

  show(tab) {
    this.#open(tab);
    this.focused = true;
    this.inNote = false;
    if (tab === 'usage') this.#usage.update(USAGE_FRESH);
    else this.view?.refresh();
  }

  close() {
    clearInterval(this.#timer);
    this.#timer = null;
    this.#lastTab = this.tab ?? this.#lastTab;
    this.tab = null;
    this.leave();
  }

  /** Saves every to-do for the last time. Returns what to tell the user about those that couldn't. */
  finish() {
    this.close();
    return [...this.#notes.values()].map((note) => note.finish(this.store.dir)).filter(Boolean);
  }

  /** Gives the keyboard back to the session. */
  leave() {
    for (const note of this.#notes.values()) note.save();
    this.focused = false;
    this.wide = false;
  }

  /** Says which session to show, as { pane, cwd, shared }. */
  follow(target) {
    this.target = target;
  }

  get view() {
    if (this.tab === 'usage') return this.#usage;
    if (!this.tab || !this.target) return null;
    const { pane, cwd, shared } = this.target;
    if (this.tab === 'plan') {
      if (!pane) return new Plan(null, false);
      let plan = this.#plans.get(pane);
      if (!plan) this.#plans.set(pane, plan = new Plan(pane, shared));
      plan.shared = shared;
      return plan;
    }
    if (this.tab === 'prompts') {
      if (!pane) return new Prompts(null);
      let prompts = this.#prompts.get(pane);
      if (!prompts) this.#prompts.set(pane, prompts = new Prompts(pane));
      prompts.shared = shared;
      return prompts;
    }
    let view = this.#files.get(cwd);
    if (!view) this.#files.set(cwd, view = new Files(cwd));
    return view;
  }

  /** The to-do of the session's folder. */
  get note() {
    if (!this.target) return null;
    const { cwd } = this.target;
    let note = this.#notes.get(cwd);
    if (!note) this.#notes.set(cwd, note = new Note(cwd, this.onChange));
    return note;
  }

  get viewer() {
    return this.view?.document ?? null;
  }

  /** Handles a key. Esc returns to the session. */
  input(token) {
    const name = token.type === 'key' ? keyName(token.raw) : '';
    if (this.inNote && this.settings.get('note')) {
      if (name === 'esc') this.focused = false;
      else if (name === 'tab') this.inNote = false;
      else if (['copy', 'cut'].includes(editAction(token)?.do)) {
        const text = this.note?.selectedText;
        if (text) this.onCopy(text);
        this.note?.input(token);
      }
      else if (token.type === 'key' || token.type === 'paste') this.note?.input(token);
      return;
    }
    if (token.type !== 'key') return;
    const { viewer } = this;
    if (name === 'ctrl+c') {
      if (viewer?.selection) this.#copy(viewer);
    } else if (name === 'esc') this.focused = false;
    else if (name === 'tab') {
      const { tabs } = this;
      this.show(tabs[(tabs.indexOf(this.tab) + 1) % tabs.length]);
    } else this.view?.key(name);
  }

  /** Handles a mouse event on the panel. Returns what a drag should do, if one starts. */
  mouse(event, target) {
    if (!this.tab) return null; // It closed after the last frame was drawn.
    if (event.kind === 'wheel') {
      (target.inNote ? this.note : this.view)?.wheel(-event.button * this.settings.get('wheelLines'));
      return null;
    }
    if (event.kind !== 'press' || event.button !== 0) return null;
    if (target.noteLine) return this.#dragNote(event, target);
    if (target.hideNote) {
      this.#hideNote();
      return null;
    }
    if (target.inNote) this.#noteFromSession &&= this.focused && this.inNote;
    this.focused = true;
    this.inNote = target.inNote === true;
    if (this.viewer) this.viewer.selection = null;
    if (target.close) this.close();
    else if (target.tab) this.show(target.tab);
    else if (target.back) this.view?.back?.();
    else if (target.note !== undefined) this.note?.click(target.note, event.x - target.x);
    else if (target.resolve !== undefined) this.note?.resolve(target.resolve);
    else if (target.day) this.view?.choose?.(target.day);
    else if (target.plan) this.view?.step?.(target.plan);
    else if (target.row !== undefined) this.view?.open?.(target.row);
    else if (target.viewer) return this.#select(event, target);
    return null;
  }

  #dragNote(from, { noteLine: { rows, total } }) {
    const finish = () => {
      if (this.#noteRows === null) return;
      const { min, max } = SETTINGS.noteHeight;
      this.settings.set('noteHeight', Math.max(min, Math.min(max, Math.round((this.#noteRows / total) * 100))));
      this.#noteRows = null;
    };
    return {
      move: (e) => {
        if (this.#noteRows !== null || e.y !== from.y) this.#noteRows = rows + from.y - e.y;
      },
      end: finish,
      cancel: finish,
    };
  }

  #select(event, { viewer, inner }) {
    const position = (e) => ({
      x: Math.max(0, Math.min(inner.w - 1, e.x - inner.x)),
      line: Math.max(0, Math.min(viewer.lines.length - 1, viewer.scroll + Math.max(0, Math.min(inner.h - 1, e.y - inner.y)))),
    });
    const anchor = position(event);
    const last = this.#lastClick;
    const double = Date.now() - last.time < DOUBLE_CLICK && last.x === event.x && last.y === event.y;
    this.#lastClick = { time: double ? 0 : Date.now(), x: event.x, y: event.y };
    if (double) {
      if (viewer.selectWord(anchor) && this.settings.get('copyOnSelect')) this.#copy(viewer);
      return null;
    }
    return {
      move: (e) => {
        if (!viewer.selection && e.x === event.x && e.y === event.y) return;
        this.#lastClick = { time: 0 };
        if (e.y < inner.y) viewer.scrollBy(-1);
        else if (e.y >= inner.y + inner.h) viewer.scrollBy(1);
        viewer.select(anchor, position(e));
      },
      end: () => {
        if (viewer.selection && this.settings.get('copyOnSelect')) this.#copy(viewer);
      },
    };
  }

  #copy(viewer) {
    this.onCopy(viewer.selectedText());
  }

  draw(grid, t, { x, y, w, h }, edge) {
    grid.fill(x, y, w, h, t.text);
    grid.area(x, y, w, h, { type: 'panel' });
    if (edge) {
      for (let r = y; r < y + h; r++) grid.set(x, r, '│', this.focused ? t.accent : t.border);
      grid.area(x, y, 1, h, { type: 'panelEdge' });
    }
    if (w < 8) return; // Too narrow for anything.
    let at = x + 2;
    const end = x + w - 1;
    for (const tab of this.tabs) {
      const name = TABS[tab];
      const on = tab === this.tab;
      if (at + textWidth(name) > end - 2) break;
      grid.text(at, y, name, on ? `${t.strongAccent};4` : t.dim);
      grid.area(at - 1, y, textWidth(name) + 2, 1, { type: 'panel', tab });
      at += textWidth(name) + 2;
    }
    grid.text(end - 1, y, '×', t.dim);
    grid.area(end - 2, y, 3, 1, { type: 'panel', close: true });
    const inner = { x: x + 2, y: y + 2, w: Math.max(1, w - 3), h: h - 4 };
    this.#noteShown = false;
    if (inner.h < 1) return;
    const note = this.settings.get('note') ? this.note : null;
    const writing = note !== null && this.inNote;
    const total = h - 3; // Between the tabs and the last row.
    const most = total - MIN_VIEW - 2; // The line and a gap go between them.
    let rows = 0; // Too short for both: only the one in use is shown.
    if (note && most >= MIN_NOTE) {
      rows = this.#noteRows ?? Math.round(total * this.settings.get('noteHeight') / 100);
      rows = Math.max(MIN_NOTE, Math.min(most, rows));
    } else if (writing) rows = total - 1;
    if (rows) this.#drawNote(grid, t, { x: inner.x, y: y + h - 1 - rows, w: inner.w, h: rows }, total, writing);
    const viewRows = rows ? total - rows - 2 : inner.h;
    if (viewRows > 0) this.view?.draw(grid, t, { ...inner, h: viewRows }, this.focused && !writing);
    grid.text(inner.x, y + h - 1, (writing ? note : this.view)?.hint ?? '', t.dim, inner.w);
  }

  #drawNote(grid, t, area, total, writing) {
    const { x, y, w, h } = area;
    const { note } = this;
    const line = y - 1;
    this.#noteShown = true;
    grid.area(x, line, w, h + 1, { type: 'panel', inNote: true });
    grid.text(x, line, '─'.repeat(w), writing && this.focused ? t.accent : t.border);
    grid.area(x, line, w, 1, { type: 'panel', inNote: true, noteLine: { rows: h, total } });
    if (w >= 12) {
      const end = x + w - 5;
      const at = grid.text(x + 2, line, ` ${note.name}`, t.strong, end - x - 3);
      grid.text(at, line, ` · ${note.state} `, note.problem ? t.error : t.dim, Math.max(0, end - at));
      grid.text(x + w - 4, line, ' × ', t.dim);
      grid.area(x + w - 4, line, 3, 1, { type: 'panel', hideNote: true });
    }
    note.draw(grid, t, area, this.focused && writing);
  }
}
