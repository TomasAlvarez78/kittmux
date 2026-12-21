import { SETTINGS } from '../../system/settings.js';
import { editAction } from '../../terminal/editing-keys.js';
import { keyName } from '../../terminal/input.js';
import { Note } from '../note/index.js';
import { textWidth } from '../render.js';
import { bold } from '../theme.js';
import { Agents } from './agents.js';
import { Files } from './files.js';
import { Plan } from './plan.js';
import { Prompts } from './prompts.js';
import { Usage } from './usage.js';

export const TABS = { files: 'Files', plan: 'Plan', prompts: 'Prompts', agents: 'Agents', usage: 'Usage' };
const CHECK_EVERY = 1000;
const MIN_VIEW = 4; // Rows for the tab, and for the note under it.
const MIN_NOTE = 3;
const DOUBLE_CLICK = 400;
const NO_SESSION = {}; // Stands for the session when there's none.
const USAGE_FRESH = 30_000; // Opening the tab again this soon doesn't read it again.

/** The panel beside the sessions. It follows the focused one. */
export class Panel {
  #files = new Map(); // One per folder, so each keeps its place.
  #plans = new WeakMap(); // One per session.
  #prompts = new WeakMap(); // One per session.
  #agents = new WeakMap(); // One per session.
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
    this.#prepare();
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
    this.#prepare();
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
    this.#prepare();
  }

  /** Reads what the open tab and the to-do need the first time. Drawing only uses what's here. */
  #prepare() {
    if (!this.target || !this.tab) return;
    const { pane, cwd, shared } = this.target;
    const views = { plan: this.#plans, prompts: this.#prompts, agents: this.#agents }[this.tab];
    if (views) {
      const key = pane ?? NO_SESSION;
      const View = { plan: Plan, prompts: Prompts, agents: Agents }[this.tab];
      if (!views.has(key)) views.set(key, new View(pane, shared));
      views.get(key).shared = shared;
    } else if (this.tab === 'files' && !this.#files.has(cwd)) this.#files.set(cwd, new Files(cwd));
    if (this.settings.get('note') && !this.#notes.has(cwd)) this.#notes.set(cwd, new Note(cwd, this.onChange));
  }

  get view() {
    if (this.tab === 'usage') return this.#usage;
    if (!this.tab || !this.target) return null;
    const { pane, cwd } = this.target;
    const views = { plan: this.#plans, prompts: this.#prompts, agents: this.#agents }[this.tab];
    return (views ? views.get(pane ?? NO_SESSION) : this.#files.get(cwd)) ?? null;
  }

  /** The to-do of the session's folder. */
  get note() {
    return this.#notes.get(this.target?.cwd) ?? null;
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
    const fancy = this.settings.get('style') === 'fancy';
    // In the Fancy style each tab has its colour, and the focused panel takes the open one's.
    const colour = fancy ? t.tabs[this.tab] : t.accent;
    if (edge) {
      for (let r = y; r < y + h; r++) grid.set(x, r, '│', this.focused ? colour : t.border);
      grid.area(x, y, 1, h, { type: 'panelEdge' });
    }
    if (w < 8) return; // Too narrow for anything.
    let at = x + 2;
    const end = x + w - 1;
    let open = null; // Where the open tab's name is, if it's shown.
    for (const tab of this.tabs) {
      const name = TABS[tab];
      const on = tab === this.tab;
      if (at + textWidth(name) > end - 2) break;
      if (on) open = { at, width: textWidth(name) };
      grid.text(at, y, name, on ? `${bold(colour)};4` : fancy ? t.tabs[tab] : t.dim);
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
    if (viewRows > 0) this.view?.draw(grid, t, { ...inner, h: viewRows }, this.focused && !writing, fancy);
    const hintEnd = grid.text(inner.x + (fancy ? 2 : 0), y + h - 1, (writing ? note : this.view)?.hint ?? '', t.dim, inner.w - (fancy ? 3 : 0));
    if (fancy) this.#drawBoxes(grid, t, { x, y, w, h }, { hintEnd, open, noteLine: rows ? y + h - 2 - rows : null, colour });
  }

  /**
   * The Fancy style: the panel as a box, with a line under the tabs that is thick under the open one, the to-do as a
   * second box below, and the hint on the bottom edge. Only the free columns beside the content are used.
   */
  #drawBoxes(grid, t, { x, y, w, h }, { hintEnd, open, noteLine, colour }) {
    const [left, right, bottom] = [x + 1, x + w - 1, y + h - 1];
    if (h < 4 || right - left < 4) return;
    const border = this.focused ? colour : t.border;
    grid.text(left, y + 1, `╭${'─'.repeat(right - left - 1)}╮`, border);
    if (open) grid.text(open.at, y + 1, '━'.repeat(open.width), bold(colour));
    for (let r = y + 2; r < bottom; r++) {
      grid.set(left, r, r === noteLine ? '├' : '│', border);
      grid.set(right, r, r === noteLine ? '┤' : '│', border);
    }
    grid.text(left, bottom, '╰', border);
    grid.set(x + 2, bottom, '─', border);
    if (hintEnd < right - 1) grid.text(hintEnd + 1, bottom, '─'.repeat(right - hintEnd - 1), border);
    grid.text(right, bottom, '╯', border);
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
