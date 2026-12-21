import { drawCat, meow } from '../ui/cats.js';
import { drawKeyMenu } from '../ui/dialogs/index.js';
import { drawGauge, gauge } from '../ui/gauge.js';
import { Grid, diff, fit } from '../ui/render.js';
import { STATUS, drawSidebar, waitingSessions } from '../ui/sidebar/index.js';
import { createTheme } from '../ui/theme.js';

const FRAME = 16;

/**
 * Draws the whole screen, as few times as needed, and shows messages in the last row.
 * `view` is the { mode, dialog } over the sessions.
 * `onFrame` runs right before each frame, to bring up to date what it shows.
 */
export class Renderer {
  #theme = null;
  #frame = null; // What's on screen.
  #timer = null;
  #blocked = false; // Whether the terminal is still busy with the last frame.
  #stopped = false;
  #note = '';
  #noteTimer = null;

  constructor({ stdout, settings, workspaces, view, placement, panel, updates, onFrame }) {
    this.stdout = stdout;
    this.settings = settings;
    this.workspaces = workspaces;
    this.view = view;
    this.placement = placement;
    this.panel = panel;
    this.updates = updates;
    this.onFrame = onFrame;
    this.setTheme();
  }

  get #fancy() {
    return this.settings.get('style') === 'fancy';
  }

  /** Takes the colours from the settings. */
  setTheme() {
    this.#theme = createTheme(this.settings.get('theme'), this.settings.get('accent'), this.settings.fancyColours());
  }

  /** Shows a message in the last row for a while. */
  say(text, ms = 5000) {
    this.#note = text;
    clearTimeout(this.#noteTimer);
    this.#noteTimer = setTimeout(() => {
      this.#note = '';
      this.draw();
    }, ms);
    this.draw();
  }

  /** Puts text in the clipboard. */
  copy(text) {
    if (!text.trim()) return;
    this.stdout.write(`\x1b]52;c;${Buffer.from(text).toString('base64')}\x07`);
    this.say('Copied', 2000);
  }

  /** Asks for a frame. Those asked for at almost the same time are one. */
  draw() {
    if (this.#timer || this.#blocked || this.#stopped || !this.workspaces.active) return;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (this.#stopped) return;
      this.onFrame();
      const next = this.#compose();
      const out = diff(this.#frame, next);
      this.#frame = next;
      // If the terminal can't keep up, wait instead of queueing frames.
      if (out) this.#blocked = !this.stdout.write(out);
    }, FRAME);
  }

  /** The terminal has caught up. */
  resume() {
    this.#blocked = false;
    this.draw();
  }

  /** Forgets what's on screen, so the next frame draws all of it. */
  reset() {
    this.#frame = null;
  }

  /** Draws no more. */
  stop() {
    this.#stopped = true;
  }

  close() {
    this.stop();
    clearTimeout(this.#timer);
    clearTimeout(this.#noteTimer);
  }

  /** What's at a place on screen: the area registered there by whoever drew it. */
  hit(x, y) {
    return this.#frame?.hit(x, y);
  }

  #compose() {
    const { columns, rows } = this.stdout;
    const grid = new Grid(columns, rows);
    const ws = this.workspaces.active;
    const { order } = ws;
    const { mode, dialog } = this.view;
    const { panes, dividers, handles } = this.placement.place(ws);
    if (ws.zoomed && ws.focused !== null) {
      this.#drawPane(grid, ws.focused, this.placement.area(), order);
    } else {
      // In the Fancy style the boxes have their own edges, so the dividers stay empty, still there to be dragged.
      if (!this.#fancy) for (const d of dividers) for (let y = d.y; y < d.y + d.h; y++) grid.set(d.x, y, '│', this.#theme.main.border);
      for (const [id, rect] of panes) this.#drawPane(grid, id, rect, order);
      for (const handle of handles) {
        if (handle.dir === 'row') grid.area(handle.x, handle.y, 1, handle.h, { type: 'handle', handle });
        else {
          // Stacked panes are resized by the title rows along the split. Clicking one also focuses it.
          for (const [id, r] of panes) {
            if (r.y === handle.y && r.x >= handle.x && r.x < handle.x + handle.w) grid.area(r.x, r.y, r.w, 1, { type: 'handle', handle, id });
          }
        }
      }
    }
    if (!order.length && !dialog) {
      const { x, w, h } = this.placement.area();
      const text = meow('No sessions. Press c to start one, or q to quit.');
      grid.text(x + Math.max(0, Math.floor((w - text.length) / 2)), Math.floor(h / 2), text, this.#theme.terminal.dim, w);
      drawCat(grid, this.#theme.terminal.text, { x, y: 0, w: Math.floor(w / 2) + 4, h: Math.floor(h / 2) - 1 });
    }
    if (this.placement.sidebarWidth) {
      drawSidebar(grid, {
        workspaces: this.workspaces.list,
        active: ws,
        width: this.placement.sidebarWidth,
        height: rows - 1,
        theme: this.#theme.sidebar,
        waiting: this.settings.get('waitingList') ? waitingSessions(this.workspaces.list) : [],
        reminder: this.settings.get('keyReminder') ? this.settings.label('prefix') : null,
        fancy: this.#fancy,
      });
    }
    const area = this.placement.panelArea();
    if (area) {
      if (this.panel.focused || area.covers) grid.cursor = null;
      this.panel.draw(grid, this.#theme.main, area, !area.covers);
    }
    this.#drawFooter(grid, rows - 1);
    if (dialog) {
      grid.cursor = null;
      dialog.draw(grid, this.#theme.dialog);
    } else if (mode === 'prefix') {
      grid.cursor = null;
      drawKeyMenu(grid, this.#theme.dialog, this.settings.label('prefix'));
    }
    return grid;
  }

  #drawPane(grid, id, rect, order) {
    const { active } = this.workspaces;
    const pane = active.panes.get(id);
    const on = id === active.focused && !this.panel.focused;
    const t = this.#theme.main;
    const { icon, style } = STATUS[pane.status];
    const label = meow(STATUS[pane.status].label);
    // In the Fancy style, each pane is in a box, so the title row sits between its corners.
    const fancy = this.#fancy;
    const edge = fancy ? 1 : 0;
    const right = rect.x + rect.w - edge;
    // In the Fancy style, each tool has its colour, and so has the focused pane's box. A shell's colour is a quiet one,
    // so a focused shell takes the accent.
    const tool = fancy && t.tools[pane.agent?.id ?? 'shell'];
    const [own, nameStyle] = !tool ? [on ? t.accent : t.border, on ? t.strongAccent : t.text]
      : !on ? [t.border, tool] : pane.agent ? [tool, `1;${tool}`] : [t.accent, t.strongAccent];
    // A colour chosen for the focused pane takes the place of its tool's, on the box only.
    const line = fancy && on && t.selected ? t.selected : own;
    for (let x = rect.x; x < rect.x + rect.w; x++) grid.set(x, rect.y, '─', line);
    if (fancy) this.#drawBox(grid, rect, line);
    let x = grid.text(rect.x + edge, rect.y, ` ${order.indexOf(id) + 1} ${pane.name} `, nameStyle, Math.max(0, rect.w - 2 * edge));
    const used = pane.context === null ? 0 : gauge(pane.context).text.length + 1;
    const room = right - x - label.length - 5 - used; // The status and the context are worth more than the topic.
    if (pane.title !== pane.name && room > 8) x = grid.text(x, rect.y, `· ${fit(pane.title, room - 3)} `, on ? t.strong : t.text);
    x = grid.text(x, rect.y, label ? `${icon} ${label} ` : `${icon} `, t[style], Math.max(0, right - x));
    if (pane.scroll) x = grid.text(x, rect.y, `↑${pane.scroll} `, t.note, Math.max(0, right - x));
    if (pane.context !== null) x = drawGauge(grid, x, rect.y, pane.context, t, right - x);
    if (right - x > 6) grid.text(x, rect.y, `${fit(pane.cwd, right - x - 1, true)} `, t.dim);

    const inner = this.placement.inside(rect);
    grid.area(rect.x, rect.y, rect.w, 1, { type: 'session', id });
    if (inner.w < 1 || inner.h < 1) return;
    // The whole pane below its title, so a click on the box's border focuses it too.
    grid.area(rect.x, rect.y + 1, rect.w, rect.h - 1, { type: 'pane', pane, inner });
    if (!pane.session) {
      if (!pane.message) return;
      const lines = [pane.message.title, ...pane.message.detail.split('\n'), '', `Enter to start it again · ${this.settings.label('prefix')} x to close`];
      lines.slice(0, inner.h).forEach((line, i) => {
        grid.text(inner.x + 1, inner.y + i, line, i === 0 ? this.#theme.terminal.error : this.#theme.terminal.dim, inner.w - 1);
      });
      return;
    }
    const { term, cursorVisible } = pane.session;
    grid.terminal(term, inner, pane.scroll, pane.selection?.tester());
    if (on && cursorVisible && pane.scroll === 0) {
      const { cursorX, cursorY } = term.buffer.active;
      const cx = Math.min(cursorX, inner.w - 1);
      if (cursorY < inner.h) grid.cursor = { x: inner.x + cx, y: inner.y + cursorY };
    }
  }

  /** The Fancy style's box around a pane: the corners of its title row, its sides and its bottom row. */
  #drawBox(grid, { x, y, w, h }, style) {
    if (w < 2) return;
    const right = x + w - 1;
    grid.set(x, y, '╭', style);
    grid.set(right, y, '╮', style);
    if (h < 2) return;
    for (let r = y + 1; r < y + h - 1; r++) {
      grid.set(x, r, '│', style);
      grid.set(right, r, '│', style);
    }
    grid.text(x, y + h - 1, `╰${'─'.repeat(w - 2)}╯`, style);
  }

  #drawFooter(grid, y) {
    const { pane, zoomed } = this.workspaces.active;
    const { mode } = this.view;
    const hints = {
      normal: `${this.settings.label('prefix')} then ? for keys`,
      prefix: 'Press one of these keys · Esc to cancel',
      resize: 'RESIZE  arrows or hjkl to move the divider · Esc when done',
      scroll: `SCROLL  ${pane?.scroll ?? 0} lines back · arrows, PgUp, PgDn · Esc to return`,
    };
    const on = mode !== 'normal';
    const t = on ? this.#theme.bar : this.#theme.sidebar;
    grid.fill(0, y, grid.cols, 1, t.text);
    const update = this.updates.ready && !this.#note && !on;
    const text = this.#note && !on ? this.#note : update ? `New version: click to restart, or ${this.settings.label('prefix')} U` : hints[mode];
    const end = grid.text(1, y, text, this.#note || update ? t.note : t.dim, grid.cols - 2);
    if (on) return;
    const fancy = this.#fancy;
    // In the Fancy style, the keys of the hint in colour. What's drawn later on the right covers them in a narrow window.
    if (fancy && !this.#note && !update) {
      const prefix = this.settings.label('prefix');
      grid.text(1, y, prefix, t.accent, grid.cols - 2);
      if (text.startsWith(`${prefix} then ? `)) grid.text(1 + prefix.length + 6, y, '?', t.accent);
    }
    const gear = ' ⚙ Settings ';
    const x = grid.cols - gear.length;
    grid.text(x, y, gear, t.text);
    grid.area(0, y, x, 1, { type: update ? 'restart' : 'help' });
    grid.area(x, y, gear.length, 1, { type: 'settings' });
    if (zoomed) grid.text(x - 8, y, ' ZOOMED ', t.strongAccent);
    if (!fancy) return;
    // How many sessions wait, are done or work, as many as fit, keeping first those that need the user.
    const room = x - (zoomed ? 8 : 0) - 1 - (end + 2);
    const parts = [];
    let used = 0;
    for (const status of ['waiting', 'done', 'working']) {
      const n = this.workspaces.list.reduce((sum, w) => sum + w.count(status), 0);
      const part = `[${n} ${status}]`;
      if (!n) continue;
      if (used + part.length > room) break; // Never a less urgent one in place of one that didn't fit.
      parts.push([part, status]);
      used += part.length + 1;
    }
    let at = x - (zoomed ? 8 : 0) - used;
    for (const [part, status] of parts) at = grid.text(at, y, part, t[status]) + 1;
  }
}
