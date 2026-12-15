import { agents } from './agents/index.js';
import { Confirm, Help, Picker, SettingsDialog } from './dialogs.js';
import { InputParser, encode, keyName } from './input.js';
import { findExecutable } from './launch.js';
import * as layout from './layout.js';
import { Pane } from './pane.js';
import { isWindows } from './platform.js';
import { Grid, diff, fit } from './render.js';
import { STATUS, drawSidebar } from './sidebar.js';
import { createTheme } from './theme.js';

const FRAME = 16;
const DIRECTIONS = {
  h: 'left', j: 'down', k: 'up', l: 'right', left: 'left', down: 'down', up: 'up', right: 'right',
};
// Alternate screen, marked pastes, no wheel-to-arrow translation, no automatic wrapping.
const ENTER = '\x1b[?1049h\x1b[?2004h\x1b[?1007l\x1b[?7l\x1b]2;kittmux\x07';
const LEAVE = '\x1b[0m\x1b[?7h\x1b[?1007h\x1b[?2004l\x1b[?25h\x1b[?1049l';

export class App {
  #panes = new Map();
  #tree = null;
  #focused = null;
  #zoomed = false;
  #theme = null;
  #mode = 'normal'; // normal, prefix, resize or scroll
  #dialog = null;
  #note = '';
  #noteTimer = null;
  #colors = {};
  #frame = null;
  #frameTimer = null;
  #blocked = false;
  #quitting = null;
  #crash = null;
  #done = Promise.withResolvers();

  constructor({ store, settings, stdin = process.stdin, stdout = process.stdout }) {
    this.store = store;
    this.settings = settings;
    this.#setTheme();
    this.stdin = stdin;
    this.stdout = stdout;
  }

  /** Runs until the user quits. `open` is a tool to start straight away. */
  async run({ state = null, note = '', open = null, cwd = process.cwd() }) {
    const { stdin, stdout } = this;
    this.cwd = cwd;
    const parser = new InputParser((token) => this.#input(token));
    const onInput = (data) => parser.push(data);
    const onResize = () => {
      this.#frame = null;
      this.#arrange();
    };
    const onDrain = () => {
      this.#blocked = false;
      this.#draw();
    };
    const onSignal = () => this.quit();
    const onCrash = (error) => {
      this.#crash ??= error;
      this.quit();
    };
    const signals = ['SIGHUP', 'SIGTERM', 'SIGINT', ...(isWindows ? ['SIGBREAK'] : [])];

    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.on('data', onInput);
    stdout.on('resize', onResize);
    stdout.on('drain', onDrain);
    stdout.on('error', onSignal); // The terminal window has gone.
    for (const s of signals) process.on(s, onSignal);
    process.on('uncaughtException', onCrash);
    stdout.write(ENTER);
    try {
      // Pass the real terminal's colours on to tools that ask. Windows consoles may not answer.
      if (!isWindows) {
        stdout.write('\x1b]10;?\x1b\\\x1b]11;?\x1b\\');
        await new Promise((resolve) => { setTimeout(resolve, 80); });
      }
      if (note) this.#say(note, 10_000);
      if (state) this.#restore(state);
      if (open) this.#open(open, cwd);
      else if (!this.#panes.size) this.#pick();
      this.#draw();
      await this.#done.promise;
    } finally {
      clearTimeout(this.#frameTimer);
      clearTimeout(this.#noteTimer);
      for (const s of signals) process.off(s, onSignal);
      process.off('uncaughtException', onCrash);
      stdin.off('data', onInput);
      stdout.off('resize', onResize);
      stdout.off('drain', onDrain);
      try {
        stdin.setRawMode(false);
      } catch { /* The terminal window has gone. */ }
      stdin.pause();
      stdout.write(LEAVE);
    }
    if (this.#crash) throw this.#crash;
  }

  /** Saves the layout, then stops every session. */
  quit() {
    this.#quitting ??= (async () => {
      this.#save();
      await Promise.allSettled([...this.#panes.values()].map((p) => p.close()));
      this.#done.resolve();
    })();
    return this.#quitting;
  }

  // ---- Sessions ----

  #restore(state) {
    this.#tree = state.layout;
    this.#zoomed = state.zoomed === true;
    for (const saved of state.panes) this.#track(new Pane(saved));
    this.#focused = this.#panes.has(state.focused) ? state.focused : layout.leaves(this.#tree)[0] ?? null;
    this.#arrange();
    const key = (p) => `${p.agent?.id} ${p.cwd}`;
    for (const pane of this.#panes.values()) {
      const shared = [...this.#panes.values()].filter((p) => key(p) === key(pane)).length > 1;
      this.#start(pane, { resume: pane.conversation !== null, shared });
      if (shared && pane.agent?.sharedHint) this.#say(pane.agent.sharedHint, 10_000);
    }
    this.#focus(this.#focused);
    this.#save();
  }

  #track(pane) {
    this.#panes.set(pane.id, pane);
    pane.on('change', () => this.#draw());
    pane.on('clipboard', (data) => this.stdout.write(`\x1b]52;${data}\x07`));
    pane.on('waiting', () => this.settings.get('bellWaiting') && this.stdout.write('\x07'));
    pane.on('done', () => this.settings.get('bellDone') && this.stdout.write('\x07'));
    pane.on('restarted', () => {
      this.#say(`${pane.name}: nothing to resume, so a new conversation was started`);
      this.#save();
    });
    pane.on('finished', () => this.#remove(pane));
  }

  #start(pane, options = {}) {
    const { w, h } = this.#inner(pane.id);
    pane.start({ cols: w, rows: h, colors: this.#colors, ...options });
  }

  #open(agent, cwd, dir = null) {
    const { panes } = this.#place();
    const spot = dir ? { id: this.#focused, dir } : layout.bestSplit(panes, this.#focused);
    if (this.#tree && (!spot || !layout.canSplit(panes.get(spot.id), spot.dir))) {
      this.#say('No room for another pane. Make the window bigger or close one.');
      return;
    }
    const id = Math.max(0, ...this.#panes.keys()) + 1;
    const pane = new Pane({ id, agent: agent === 'shell' ? null : agent, cwd });
    this.#tree = layout.split(this.#tree, spot?.id, spot?.dir, id);
    this.#track(pane);
    this.#arrange();
    this.#start(pane);
    this.#focus(id);
    this.#save();
  }

  #remove(pane) {
    if (this.#quitting || !this.#panes.has(pane.id)) return;
    const order = layout.leaves(this.#tree);
    const i = order.indexOf(pane.id);
    this.#tree = layout.remove(this.#tree, pane.id);
    this.#panes.delete(pane.id);
    pane.close();
    if (this.#focused === pane.id) {
      this.#mode = 'normal';
      this.#focus(order[i + 1] ?? order[i - 1] ?? null);
    }
    this.#arrange();
    this.#save();
  }

  #focus(id) {
    this.#focused = id;
    for (const pane of this.#panes.values()) pane.focus(pane.id === id);
    if (this.#zoomed) this.#arrange();
    this.#draw();
  }

  #save() {
    try {
      this.store?.save({
        layout: this.#tree,
        panes: [...this.#panes.values()].map((p) => p.saved()),
        focused: this.#focused,
        zoomed: this.#zoomed,
      });
    } catch (error) {
      this.#say(`Couldn't save the layout: ${error.message}`);
    }
  }

  // ---- Placement ----

  get #sidebarWidth() {
    const width = this.settings.get('sidebarWidth');
    return this.settings.get('sidebar') && this.stdout.columns >= width * 3 ? width : 0;
  }

  #area() {
    const x = this.#sidebarWidth;
    return { x, y: 0, w: Math.max(1, this.stdout.columns - x), h: Math.max(1, this.stdout.rows - 1) };
  }

  #place() {
    return layout.place(this.#tree, this.#area());
  }

  /** The part of a pane below its title row. */
  #inner(id) {
    const r = this.#zoomed && id === this.#focused ? this.#area() : this.#place().panes.get(id);
    return { x: r.x, y: r.y + 1, w: Math.max(2, r.w), h: Math.max(1, r.h - 1) };
  }

  #arrange() {
    for (const pane of this.#panes.values()) {
      const { w, h } = this.#inner(pane.id);
      pane.resize(w, h);
    }
    this.#draw();
  }

  // ---- Input ----

  #input(token) {
    if (this.#quitting) return;
    if (token.type === 'osc') {
      const m = /^(10|11);(rgb:[0-9a-fA-F/]+)$/.exec(token.data);
      if (m) this.#colors[m[1]] = m[2];
      return;
    }
    if (this.#dialog) {
      const dialog = this.#dialog;
      // The dialog may open another one, so only clear it if it's still this one.
      if (dialog.input(token) && this.#dialog === dialog) this.#dialog = null;
    } else if (this.#mode === 'prefix') {
      this.#mode = 'normal';
      if (token.type === 'key') this.#command(token.raw);
    } else if (token.raw === this.settings.get('prefix')) {
      const pane = this.#panes.get(this.#focused);
      if (pane) pane.scroll = 0;
      this.#mode = 'prefix';
    } else if (this.#mode === 'resize') {
      const direction = DIRECTIONS[keyName(token.raw)];
      if (direction) {
        this.#tree = layout.resize(this.#tree, this.#focused, direction);
        this.#arrange();
      } else {
        this.#mode = 'normal';
        this.#save();
      }
    } else if (this.#mode === 'scroll') {
      this.#scrollKey(token);
    } else {
      this.#send(token);
    }
    this.#draw();
  }

  #send(token) {
    const pane = this.#panes.get(this.#focused);
    if (!pane) {
      if (token.type === 'key') this.#command(token.raw); // Nothing is open, so skip the command key.
    } else if (pane.session) {
      pane.write(encode(token, pane.session.term.modes));
    } else if (keyName(token.raw) === 'enter') {
      this.#start(pane, { resume: pane.conversation !== null, shared: true });
      this.#save();
    }
  }

  #scrollKey(token) {
    const pane = this.#panes.get(this.#focused);
    const page = this.#inner(pane.id).h - 1;
    const moves = {
      up: 1, k: 1, down: -1, j: -1, pageup: page, pagedown: -page, home: Infinity, end: -Infinity, g: Infinity, G: -Infinity,
    };
    const lines = moves[keyName(token.raw)];
    if (lines) pane.scrollBy(lines);
    else {
      pane.scroll = 0;
      this.#mode = 'normal';
    }
  }

  #command(raw) {
    const key = keyName(raw);
    const pane = this.#panes.get(this.#focused);
    const direction = DIRECTIONS[key];
    if (key === 'c') this.#pick();
    else if (key === '?') this.#dialog = new Help(this.settings.label('prefix'));
    else if (key === 's') this.#openSettings();
    else if (key === 'q') this.#askQuit();
    else if (key === 'b') {
      this.settings.step('sidebar', 1);
      this.#settingChanged('sidebar');
    } else if (/^[1-9]$/.test(key)) {
      const id = layout.leaves(this.#tree)[key - 1];
      if (id !== undefined) this.#focus(id);
    } else if (key === 'o') this.#nextNeedingAttention();
    else if (!pane) return;
    else if (raw === this.settings.get('prefix')) pane.write(raw);
    else if (key === 'v') this.#pick('row');
    else if (key === '-') this.#pick('col');
    else if (key === 'x') this.#askClose(pane);
    else if (key === 'r') this.#mode = 'resize';
    else if (key === 'e') {
      if (pane.session?.term.buffer.active.baseY) this.#mode = 'scroll';
      else this.#say('Nothing to scroll back to. This program may have its own scrolling.');
    } else if (key === 'z') {
      this.#zoomed = !this.#zoomed;
      this.#arrange();
      this.#save();
    } else if (direction) {
      const id = layout.neighbour(this.#place().panes, this.#focused, direction);
      if (id !== null) this.#focus(id);
    }
  }

  #openSettings() {
    this.#dialog = new SettingsDialog(this.settings, {
      onChange: (key) => this.#settingChanged(key),
      onKeys: () => { this.#dialog = new Help(this.settings.label('prefix')); },
    });
  }

  #settingChanged(key) {
    if (this.settings.error) this.#say(`Couldn't save the settings: ${this.settings.error}`);
    if (key === 'theme' || key === 'accent') this.#setTheme();
    if (key === 'sidebar' || key === 'sidebarWidth') this.#arrange();
    this.#draw();
  }

  #nextNeedingAttention() {
    const order = layout.leaves(this.#tree);
    const at = order.indexOf(this.#focused);
    const next = [...order.slice(at + 1), ...order.slice(0, Math.max(0, at))];
    const id = ['waiting', 'done'].flatMap((s) => next.filter((n) => this.#panes.get(n).status === s))[0];
    if (id === undefined) this.#say('No other session needs you');
    else this.#focus(id);
  }

  #pick(dir = null) {
    if (dir && !layout.canSplit(this.#place().panes.get(this.#focused), dir)) {
      this.#say('This pane is too small to split that way');
      return;
    }
    this.#dialog = new Picker({
      choices: [
        ...agents.map((a) => ({ id: a.id, name: a.name, installed: findExecutable(a.command) !== null })),
        { id: 'shell', name: 'Shell', installed: true },
      ],
      cwd: this.#panes.get(this.#focused)?.cwd ?? this.cwd,
      onDone: (agent, cwd) => this.#open(agent, cwd, dir),
    });
  }

  #askClose(pane) {
    if (pane.status !== 'working') this.#remove(pane);
    else this.#dialog = new Confirm(`${pane.name} is still working. Close it?`, () => this.#remove(pane));
  }

  #askQuit() {
    const working = [...this.#panes.values()].filter((p) => p.status === 'working').length;
    if (!working) this.quit();
    else {
      const who = working === 1 ? '1 session is' : `${working} sessions are`;
      this.#dialog = new Confirm(`${who} still working and will stop. Quit?`, () => this.quit());
    }
  }

  // ---- Drawing ----

  #setTheme() {
    this.#theme = createTheme(this.settings.get('theme'), this.settings.get('accent'));
  }

  #say(text, ms = 5000) {
    this.#note = text;
    clearTimeout(this.#noteTimer);
    this.#noteTimer = setTimeout(() => {
      this.#note = '';
      this.#draw();
    }, ms);
    this.#draw();
  }

  #draw() {
    if (this.#frameTimer || this.#blocked || this.#quitting) return;
    this.#frameTimer = setTimeout(() => {
      this.#frameTimer = null;
      if (this.#quitting) return;
      const next = this.#compose();
      const out = diff(this.#frame, next);
      this.#frame = next;
      // If the terminal can't keep up, wait instead of queueing frames.
      if (out) this.#blocked = !this.stdout.write(out);
    }, FRAME);
  }

  #compose() {
    const { columns, rows } = this.stdout;
    const grid = new Grid(columns, rows);
    const order = layout.leaves(this.#tree);
    const { panes, dividers } = this.#place();
    if (this.#zoomed && this.#focused !== null) {
      this.#drawPane(grid, this.#focused, this.#area(), order);
    } else {
      for (const d of dividers) for (let y = d.y; y < d.y + d.h; y++) grid.set(d.x, y, '│', this.#theme.main.border);
      for (const [id, rect] of panes) this.#drawPane(grid, id, rect, order);
    }
    if (!order.length && !this.#dialog) {
      const { x, w, h } = this.#area();
      const text = 'No sessions. Press c to start one, or q to quit.';
      grid.text(x + Math.max(0, Math.floor((w - text.length) / 2)), Math.floor(h / 2), text, this.#theme.terminal.dim, w);
    }
    if (this.#sidebarWidth) {
      drawSidebar(grid, {
        panes: order.map((id) => this.#panes.get(id)),
        focusedId: this.#focused,
        width: this.#sidebarWidth,
        height: rows - 1,
        theme: this.#theme.sidebar,
      });
    }
    this.#drawFooter(grid, rows - 1);
    if (this.#dialog) {
      grid.cursor = null;
      this.#dialog.draw(grid, this.#theme.dialog);
    }
    return grid;
  }

  #drawPane(grid, id, rect, order) {
    const pane = this.#panes.get(id);
    const on = id === this.#focused;
    const t = this.#theme.main;
    const { icon, label, style } = STATUS[pane.status];
    const right = rect.x + rect.w;
    for (let x = rect.x; x < right; x++) grid.set(x, rect.y, '─', on ? t.accent : t.border);
    let x = grid.text(rect.x, rect.y, ` ${order.indexOf(id) + 1} ${pane.name} `, on ? t.strongAccent : t.text, rect.w);
    x = grid.text(x, rect.y, label ? `${icon} ${label} ` : `${icon} `, t[style], Math.max(0, right - x));
    if (right - x > 6) grid.text(x, rect.y, `${fit(pane.cwd, right - x - 1, true)} `, t.dim);

    const inner = { x: rect.x, y: rect.y + 1, w: rect.w, h: rect.h - 1 };
    if (inner.h < 1) return;
    if (!pane.session) {
      if (!pane.message) return;
      const lines = [pane.message.title, ...pane.message.detail.split('\n'), '', `Enter to start it again · ${this.settings.label('prefix')} x to close`];
      lines.slice(0, inner.h).forEach((line, i) => {
        grid.text(inner.x + 1, inner.y + i, line, i === 0 ? this.#theme.terminal.error : this.#theme.terminal.dim, inner.w - 1);
      });
      return;
    }
    const { term, cursorVisible } = pane.session;
    grid.terminal(term, inner, pane.scroll);
    if (on && cursorVisible && pane.scroll === 0) {
      const { cursorX, cursorY } = term.buffer.active;
      const cx = Math.min(cursorX, inner.w - 1);
      if (cursorY < inner.h) grid.cursor = { x: inner.x + cx, y: inner.y + cursorY };
    }
  }

  #drawFooter(grid, y) {
    const pane = this.#panes.get(this.#focused);
    const hints = {
      normal: `${this.settings.label('prefix')} then ? for keys · s for settings`,
      prefix: 'c new · v - split · hjkl move · 1-9 go to · o needs you · z zoom · r resize · e scroll · b sidebar · s settings · x close · q quit',
      resize: 'RESIZE  arrows or hjkl to move the divider · Esc when done',
      scroll: `SCROLL  ${pane?.scroll ?? 0} lines back · arrows, PgUp, PgDn · Esc to return`,
    };
    const on = this.#mode !== 'normal';
    const t = on ? this.#theme.bar : this.#theme.sidebar;
    grid.fill(0, y, grid.cols, 1, t.text);
    const text = this.#note && !on ? this.#note : hints[this.#mode];
    grid.text(1, y, text, this.#note ? t.note : t.dim, grid.cols - 2);
    if (this.#zoomed && !on) grid.text(grid.cols - 7, y, 'ZOOMED', t.strongAccent);
  }
}
