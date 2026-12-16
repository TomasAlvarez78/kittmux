import { agents } from '../agents/index.js';
import { Alerts } from '../system/alert.js';
import {
  Confirm, Help, HistoryList, Picker, SettingsDialog, ToolPath, WorkspaceForm, WorkspaceList,
  drawKeyMenu,
} from '../ui/dialogs/index.js';
import { drawCat, meow, setKittyMode } from '../ui/cats.js';
import { lineKey } from '../terminal/editing-keys.js';
import { InputParser, encode, keyName } from '../terminal/input.js';
import { KEYS_OFF, KEYS_ON } from '../terminal/keys.js';
import * as layout from './layout.js';
import { MOUSE_OFF, MOUSE_ON, encodeMouse } from '../terminal/mouse.js';
import { isWindows } from '../system/platform.js';
import { Panel } from '../ui/panel/index.js';
import { Grid, diff, fit } from '../ui/render.js';
import { Selection } from '../terminal/selection.js';
import { SETTINGS } from '../system/settings.js';
import { STATUS, drawSidebar, waitingSessions } from '../ui/sidebar.js';
import { createTheme } from '../ui/theme.js';
import { locateTool, setToolPaths } from '../system/tools.js';
import { stopUsage } from '../agents/shared/usage.js';
import { Workspace } from './workspace.js';
import { Updates } from './update.js';

const FRAME = 16;
const RESIZE_DELAY = 60; // Programs redraw on every resize, so don't pass on each step of a drag.
const DOUBLE_CLICK = 400;
const TOPICS_EVERY = 2000; // How often conversations are looked at for what they're about.
const UPDATES_EVERY = 3000; // How often kittmux's own code is looked at.
const TIMES_EVERY = 30_000; // How often the times in the waiting list are brought up to date.
const MIN_PANES = 40; // With less room than this beside the panel, the panel covers the panes.
const PANEL_KEYS = { f: 'files', p: 'plan', m: 'prompts', u: 'usage' };
const DIRECTIONS = {
  h: 'left', j: 'down', k: 'up', l: 'right', left: 'left', down: 'down', up: 'up', right: 'right',
};
// Alternate screen, reports of the window gaining or losing focus, marked pastes, no wheel-to-arrow translation, no automatic wrapping.
const ENTER = `\x1b[?1049h\x1b[?1004h\x1b[?2004h\x1b[?1007l\x1b[?7l\x1b]2;kittmux\x07${KEYS_ON}`;
const LEAVE = `${KEYS_OFF}${MOUSE_OFF}\x1b[0m\x1b[?7h\x1b[?1007h\x1b[?2004l\x1b[?1004l\x1b[?25h\x1b[?1049l`;

export class App {
  #workspaces = [];
  #active = null;
  #theme = null;
  #mode = 'normal'; // normal, prefix, resize or scroll
  #dialog = null;
  #drag = null; // What the mouse button is holding: a divider, a selection or a program.
  #lastClick = { time: 0 };
  #resizeTimer = null;
  #timesTimer = null;
  #topicsTimer = null;
  #updatesTimer = null;
  #panelWidth = null; // While its edge is being dragged.
  #note = '';
  #noteTimer = null;
  #colors = {};
  #frame = null;
  #frameTimer = null;
  #blocked = false;
  #quitting = null;
  #inFront = true; // Whether this window has the keyboard, as far as the terminal says.
  #crash = null;
  #done = Promise.withResolvers();

  constructor({ store, settings, stdin = process.stdin, stdout = process.stdout }) {
    this.store = store;
    this.settings = settings;
    this.#setTheme();
    this.stdin = stdin;
    this.stdout = stdout;
    this.alerts = new Alerts(stdout);
    this.updates = new Updates();
    setKittyMode(settings.get('kittyMode'));
    this.restart = false; // Whether to start again after it ends.
    this.panel = new Panel({ settings, store, onChange: () => this.#draw(), onCopy: (text) => this.#copyText(text) });
  }

  /** Runs until the user quits. `open` is a tool to start straight away. */
  async run({ state = null, note = '', open = null, cwd = process.cwd() }) {
    const { stdin, stdout } = this;
    const parser = new InputParser((token) => this.#input(token));
    const onInput = (data) => parser.push(data);
    const onResize = () => {
      this.#cancelDrag();
      this.#frame = null;
      this.#arrange();
    };
    const onDrain = () => {
      this.#blocked = false;
      this.#draw();
    };
    const onSignal = () => {
      this.restart = false; // Even if it was about to.
      this.quit();
    };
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
    if (this.settings.get('mouse')) stdout.write(MOUSE_ON);
    try {
      // Pass the real terminal's colours on to tools that ask. Windows consoles may not answer.
      if (!isWindows) {
        stdout.write('\x1b]10;?\x1b\\\x1b]11;?\x1b\\');
        await new Promise((resolve) => { setTimeout(resolve, 80); });
      }
      if (this.#quitting) return; // Told to close before it opened anything.
      if (note) this.#say(note, 10_000);
      const saved = state ?? { active: 1, workspaces: [{ id: 1, name: 'Main', cwd }] };
      for (const w of saved.workspaces) this.#addWorkspace(w);
      this.panel.restore(saved.panel);
      this.#activate(this.#workspaces.find((w) => w.id === saved.active) ?? this.#workspaces[0]);
      if (open) this.#open(open, cwd);
      else if (!this.#active.panes.size) this.#pick();
      this.#draw();
      this.#timesTimer = setInterval(() => this.#sidebarWidth && this.settings.get('waitingList') && this.#draw(), TIMES_EVERY);
      this.#topicsTimer = setInterval(() => this.#findTopics() && this.#draw(), TOPICS_EVERY);
      // Without saving, a restart would lose the sessions.
      if (this.store?.locked) this.#updatesTimer = setInterval(() => this.updates.look() && this.#draw(), UPDATES_EVERY);
      await this.#done.promise;
    } finally {
      const unsaved = this.panel.finish();
      stopUsage();
      clearInterval(this.#timesTimer);
      clearInterval(this.#topicsTimer);
      clearInterval(this.#updatesTimer);
      clearTimeout(this.#frameTimer);
      clearTimeout(this.#noteTimer);
      clearTimeout(this.#resizeTimer);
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
      for (const message of unsaved) stdout.write(`${message.replace(/\n/g, '\r\n')}\r\n`);
    }
    if (this.#crash) throw this.#crash;
  }

  /** Saves the layout, then stops every session. */
  quit() {
    this.#quitting ??= (async () => {
      for (const pane of this.#allPanes()) pane.follow();
      this.#save();
      await Promise.allSettled(this.#allPanes().map((p) => p.close()));
      this.#done.resolve();
    })();
    return this.#quitting;
  }

  /** Starts the new version, if there's one and it works. Sessions are saved and opened again. */
  async #askRestart() {
    if (!this.updates.ready) {
      this.#say('This is already the newest version on this computer');
      return;
    }
    this.#say('Checking the new version…', 30_000);
    const problem = await this.updates.problem();
    if (this.#quitting) return;
    this.#say(problem || 'The new version is ready', problem ? 15_000 : 1);
    if (problem || this.#dialog) return;
    const go = () => {
      this.restart = true;
      this.quit();
    };
    const working = this.#allPanes().filter((p) => p.status === 'working').length;
    const shells = this.#allPanes().some((p) => p.status === 'shell' && p.session);
    const stops = [working && `${working} ${working === 1 ? 'session that\'s' : 'sessions that are'} working`, shells && 'what runs in the shells'].filter(Boolean);
    if (stops.length) this.#dialog = new Confirm(`Restart? It stops ${stops.join(' and ')}.`, go);
    else go();
    this.#draw();
  }

  // ---- Workspaces and sessions ----

  #allPanes() {
    return this.#workspaces.flatMap((w) => [...w.panes.values()]);
  }

  /** Whether another session has the same tool and folder. */
  #isShared(pane) {
    return this.#allPanes().some((p) => p !== pane && p.agent && p.agent === pane?.agent && p.cwd === pane.cwd);
  }

  #addWorkspace(saved) {
    const ws = new Workspace(saved);
    this.#workspaces.push(ws);
    for (const pane of ws.panes.values()) this.#track(ws, pane);
    return ws;
  }

  /** Shows a workspace. Its sessions start the first time. */
  #activate(ws) {
    this.#cancelDrag();
    this.#active = ws;
    this.#mode = 'normal';
    this.#updateFocus();
    if (!ws.started) {
      ws.started = true;
      for (const pane of ws.panes.values()) {
        const shared = this.#isShared(pane);
        this.#start(ws, pane, { resume: pane.conversation !== null, shared });
        if (shared && pane.agent?.sharedHint) this.#say(pane.agent.sharedHint, 10_000);
      }
    }
    this.#arrange();
    this.#save();
  }

  #newWorkspace() {
    this.#dialog = new WorkspaceForm({
      title: 'New workspace',
      cwd: this.#active.cwd,
      onDone: (name, cwd) => {
        const id = Math.max(...this.#workspaces.map((w) => w.id)) + 1;
        this.#activate(this.#addWorkspace({ id, name, cwd }));
        this.#pick();
      },
    });
  }

  #renameWorkspace(ws) {
    this.#dialog = new WorkspaceForm({
      title: 'Rename workspace',
      name: ws.name,
      onDone: (name) => {
        ws.name = name;
        this.#save();
      },
    });
  }

  #renameSession(pane) {
    this.#dialog = new WorkspaceForm({
      title: `Name this ${pane.name} session`,
      name: pane.label,
      hint: 'Enter to save · Empty for the automatic name · Esc to cancel',
      onDone: (name) => {
        pane.label = name;
        this.#save();
      },
    });
  }

  /** Names the sessions by what they're about. Returns whether a name changed. */
  #findTopics() {
    const on = this.settings.get('topics');
    return this.#allPanes().map((pane) => pane.findTopic(on, this.#isShared(pane))).includes(true);
  }

  #closeWorkspace(ws) {
    if (this.#workspaces.length === 1) {
      this.#say('This is the only workspace, so it can\'t be closed');
      return;
    }
    const close = () => {
      const i = this.#workspaces.indexOf(ws);
      this.#workspaces.splice(i, 1);
      for (const pane of ws.panes.values()) pane.close();
      if (ws === this.#active) this.#activate(this.#workspaces[Math.min(i, this.#workspaces.length - 1)]);
      else this.#save();
    };
    const n = ws.panes.size;
    if (!n) close();
    else this.#dialog = new Confirm(`Close ${ws.name} and its ${n === 1 ? 'session' : `${n} sessions`}?`, close);
  }

  #track(ws, pane) {
    pane.on('change', () => this.#draw());
    pane.on('clipboard', (data) => this.stdout.write(`\x1b]52;${data}\x07`));
    pane.on('waiting', () => {
      if (this.settings.get('bellWaiting')) this.alerts.play('waiting');
      this.#notify(ws, pane, 'waiting');
    });
    pane.on('done', () => {
      if (this.settings.get('bellDone')) this.alerts.play('done');
      this.#notify(ws, pane, 'done');
    });
    pane.on('ready', () => this.#notify(ws, pane, 'ready')); // Only matters if the user is in another app.
    pane.on('restarted', () => {
      this.#say(`${pane.name}: nothing to resume, so a new conversation was started`);
      this.#save();
    });
    pane.on('switched', () => this.#save());
    pane.on('finished', () => this.#remove(ws, pane));
  }

  /** Tells the user about a session they aren't looking at. Never says what's in it. */
  #notify(ws, pane, what) {
    const waiting = what === 'waiting';
    if (!this.settings.get(waiting ? 'notifyWaiting' : 'notifyDone')) return;
    const area = this.#panelArea();
    const onScreen = ws === this.#active && (!ws.zoomed || ws.focused === pane.id) && !area?.covers;
    if (this.#inFront && onScreen) return;
    this.alerts.notify({
      id: `kittmux-${ws.id}-${pane.id}`,
      title: `${pane.name} ${meow(waiting ? 'needs you' : 'has finished')}`,
      body: ws.name,
      rang: what !== 'ready' && this.settings.get(waiting ? 'bellWaiting' : 'bellDone'),
    });
  }

  #start(ws, pane, options = {}) {
    const { w, h } = this.#inner(ws, pane.id);
    pane.start({ cols: w, rows: h, colors: this.#colors, ...options });
  }

  #open(agent, cwd, dir = null, conversation = null) {
    const ws = this.#active;
    const { panes } = this.#place(ws);
    const spot = dir ? { id: ws.focused, dir } : layout.bestSplit(panes, ws.focused);
    if (ws.tree && (!spot || !layout.canSplit(panes.get(spot.id), spot.dir))) {
      this.#say('No room for another pane. Make the window bigger or close one.');
      return;
    }
    const pane = ws.add({ agent: agent === 'shell' ? null : agent, cwd, conversation }, spot);
    this.#track(ws, pane);
    this.#arrange();
    this.#start(ws, pane, { resume: conversation !== null });
    this.#focus(pane.id);
    this.#save();
  }

  #remove(ws, pane) {
    if (this.#quitting || ws.panes.get(pane.id) !== pane) return;
    if (ws === this.#active) this.#cancelDrag();
    if (ws === this.#active && ws.focused === pane.id) this.#mode = 'normal';
    ws.remove(pane);
    pane.close();
    this.#updateFocus();
    this.#arrange();
    this.#save();
  }

  #focus(id) {
    this.#active.focused = id;
    const { wide } = this.panel;
    this.panel.leave();
    this.#updateFocus();
    if (this.#active.zoomed || wide) this.#arrange();
    this.#draw();
  }

  /** Tells every pane whether it's the one being looked at. */
  #updateFocus() {
    for (const ws of this.#workspaces) {
      for (const pane of ws.panes.values()) pane.focus(ws === this.#active && pane.id === ws.focused);
    }
  }

  #save() {
    try {
      this.store?.save({ active: this.#active.id, panel: this.panel.tab, workspaces: this.#workspaces.map((w) => w.saved()) });
    } catch (error) {
      this.#say(`Couldn't save the layout: ${error.message}`);
    }
  }

  // ---- Placement ----

  get #sidebarWidth() {
    const width = this.settings.get('sidebarWidth');
    return this.settings.get('sidebar') && this.stdout.columns >= width * 3 ? width : 0;
  }

  /**
   * Where the panel is, or null. With `covers`, it lies over the panes instead of beside them.
   * That only happens while it has the keyboard, so a session being used is never hidden.
   */
  #panelArea() {
    if (!this.panel.tab) return null;
    const left = this.#sidebarWidth;
    const total = Math.max(1, this.stdout.columns - left);
    const width = this.#panelWidth ?? this.settings.get('panelWidth');
    const covers = this.panel.wide || total - width < MIN_PANES;
    if (covers && !this.panel.focused) return null;
    const w = covers ? total : width;
    return { x: left + total - w, y: 0, w, h: Math.max(1, this.stdout.rows - 1), covers };
  }

  #area() {
    const x = this.#sidebarWidth;
    const panel = this.#panelArea();
    const taken = panel && !panel.covers ? panel.w : 0;
    return { x, y: 0, w: Math.max(1, this.stdout.columns - x - taken), h: Math.max(1, this.stdout.rows - 1) };
  }

  #place(ws = this.#active) {
    return layout.place(ws.tree, this.#area());
  }

  /** The part of a pane below its title row. */
  #inner(ws, id) {
    const r = ws.zoomed && id === ws.focused ? this.#area() : this.#place(ws).panes.get(id);
    return { x: r.x, y: r.y + 1, w: Math.max(2, r.w), h: Math.max(1, r.h - 1) };
  }

  /** Gives every pane its size, including those in hidden workspaces. */
  #arrange() {
    for (const ws of this.#workspaces) {
      for (const pane of ws.panes.values()) {
        const { w, h } = this.#inner(ws, pane.id);
        pane.resize(w, h);
      }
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
    if (token.raw === '\x1b[I' || token.raw === '\x1b[O') {
      this.#inFront = token.raw === '\x1b[I';
      return;
    }
    if (!this.#active) return; // Still starting.
    if (token.type === 'mouse') {
      this.#mouse(token);
      this.#draw();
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
      const { pane } = this.#active;
      if (pane) pane.scroll = 0;
      this.#mode = 'prefix';
    } else if (this.#mode === 'resize') {
      const direction = DIRECTIONS[keyName(token.raw)];
      if (direction) {
        const ws = this.#active;
        ws.tree = layout.resize(ws.tree, ws.focused, direction);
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
    if (this.#dialog) this.#cancelDrag();
    this.#draw();
  }

  #send(token) {
    const { pane } = this.#active;
    if (this.panel.focused) {
      this.panel.input(token);
      if (!this.panel.focused) this.#leavePanel();
      return;
    }
    if (!pane) {
      if (token.type === 'key') this.#command(token.raw); // Nothing is open, so skip the command key.
    } else if (pane.session) {
      if (pane.selection && (token.edit?.do === 'copy' || (token.raw === '\x03' && !this.settings.get('copyOnSelect')))) {
        this.#copy(pane);
        pane.select(null);
        return;
      }
      // The agent adds a line instead of sending. In a shell it's the same as Enter.
      const { modes, buffer } = pane.session.term;
      // Programs such as vim, which fill the screen of a shell, have their own use for these.
      const edits = pane.agent || buffer.active.type === 'normal';
      const key = token.newline && pane.agent ? pane.agent.newline
        : (edits ? lineKey(token, { shell: !pane.agent, powershell: isWindows && !pane.agent }) : null) ?? encode(token, modes);
      if (key) pane.write(key);
    } else if (keyName(token.raw) === 'enter') {
      this.#start(this.#active, pane, { resume: pane.conversation !== null, shared: true });
      this.#save();
    }
  }

  // ---- Side panel ----

  /** Opens a tab, or closes the panel if that tab is already open. */
  #togglePanel(tab) {
    if (tab === 'usage' && !this.settings.get('usageTab')) {
      this.#say('The Usage tab is switched off in Settings');
      return;
    }
    this.#panelFollows();
    if (this.panel.tab === tab && this.#panelArea()) this.panel.close();
    else this.panel.show(tab);
    this.#arrange();
    this.#save();
  }

  #panelFollows() {
    const { pane, cwd } = this.#active;
    this.panel.follow({ pane: pane ?? null, cwd: pane?.cwd ?? cwd, shared: this.#isShared(pane) });
  }

  #closePanel() {
    this.panel.close();
    this.#arrange();
    this.#save();
  }

  /** Back to the session. */
  #leavePanel() {
    this.panel.leave();
    this.#arrange();
  }

  #dragPanel(from) {
    const finish = () => {
      if (this.#panelWidth === null) return;
      this.settings.set('panelWidth', this.#panelWidth);
      this.#panelWidth = null;
      this.#arrange();
    };
    this.#drag = {
      move: (e) => {
        if (this.#panelWidth === null && e.x === from.x) return;
        const { min, max } = SETTINGS.panelWidth;
        const room = this.stdout.columns - this.#sidebarWidth - MIN_PANES;
        this.#panelWidth = Math.max(min, Math.min(max, room, this.stdout.columns - e.x));
        this.#resizeTimer ??= setTimeout(() => {
          this.#resizeTimer = null;
          this.#arrange();
        }, RESIZE_DELAY);
      },
      end: finish,
      cancel: finish,
    };
  }

  // ---- Mouse ----

  #mouse(event) {
    const { kind, button, x, y } = event;
    if (this.#drag && (kind === 'drag' || kind === 'release')) {
      this.#drag.move?.(event);
      if (kind === 'release') {
        this.#drag.end?.(event);
        this.#drag = null;
      }
      return;
    }
    const target = this.#frame?.hit(x, y);
    if (!target) return;
    if (this.#dialog) this.#mouseInDialog(event, target);
    else if (target.type === 'pane') this.#mouseInPane(event, target);
    else if (target.type === 'panel') {
      if (kind === 'press') this.#mode = 'normal';
      const { tab } = this.panel;
      this.#drag = this.panel.mouse(event, target);
      if (this.panel.tab === tab) return;
      this.#arrange();
      this.#save();
    } else if (target.type === 'panelEdge' && kind === 'press' && button === 0) this.#dragPanel(event);
    else if (kind === 'press' && button === 0) this.#click(event, target);
  }

  /** Lets go of whatever is being dragged, because the screen is about to change. */
  #cancelDrag() {
    const drag = this.#drag;
    this.#drag = null;
    this.#lastClick = { time: 0 };
    drag?.cancel?.();
  }

  #mouseInDialog({ kind, button }, target) {
    const dialog = this.#dialog;
    let close = false;
    if (kind === 'wheel') dialog.input({ type: 'key', raw: button > 0 ? '\x1b[A' : '\x1b[B' });
    else if (kind !== 'press' || button !== 0) return;
    else if (target.type === 'outside') close = true;
    else if (target.value !== undefined) close = dialog.click(target.value);
    if (close && this.#dialog === dialog) this.#dialog = null;
  }

  #click({ x, y }, { type, workspace, pane, id, handle, raw }) {
    const ws = this.#active;
    this.#mode = 'normal';
    if (type === 'workspace') {
      if (workspace !== ws) this.#activate(workspace);
    } else if (type === 'newWorkspace') this.#newWorkspace();
    else if (type === 'waiting') this.#goTo(workspace, pane);
    else if (type === 'session') this.#focus(id);
    else if (type === 'newSession') this.#pick();
    else if (type === 'history') this.#openHistory();
    else if (type === 'settings') this.#openSettings();
    else if (type === 'restart') this.#askRestart();
    else if (type === 'help') this.#openHelp();
    else if (type === 'key' && raw) this.#command(raw);
    if (!handle) return;
    if (id !== undefined) this.#focus(id);
    let moved = false;
    const finish = () => {
      if (!moved) return;
      this.#arrange();
      this.#save();
    };
    this.#drag = {
      move: (e) => {
        moved ||= e.x !== x || e.y !== y;
        if (!moved) return;
        ws.tree = layout.drag(ws.tree, handle, e.x, e.y);
        this.#resizeTimer ??= setTimeout(() => {
          this.#resizeTimer = null;
          this.#arrange();
        }, RESIZE_DELAY);
      },
      end: finish,
      cancel: finish,
    };
  }

  #mouseInPane(event, { pane, inner }) {
    const { kind, button, x, y, alt } = event;
    const { session } = pane;
    // Positions inside the pane, kept within it while dragging outside.
    const local = (e) => [
      Math.min(inner.w - 1, Math.max(0, e.x - inner.x)), Math.min(inner.h - 1, Math.max(0, e.y - inner.y)),
    ];
    if (kind === 'press') {
      this.#mode = 'normal';
      this.#focus(pane.id);
      pane.select(null);
    }
    if (!session) return;

    const { term } = session;
    const modes = { mode: term.modes.mouseTrackingMode, sgr: session.sgrMouse };
    if (modes.mode !== 'none' && !alt && !pane.scroll) {
      const send = (e) => session.write(encodeMouse(e, ...local(e), modes));
      if (kind === 'press' || kind === 'wheel') send(event);
      if (kind === 'press') {
        // The program must hear that the button was released, whatever happens.
        const release = { ...event, kind: 'release' };
        this.#drag = { move: send, cancel: () => send(release) };
      }
      return;
    }
    if (kind === 'wheel') {
      const lines = this.settings.get('wheelLines');
      if (term.buffer.active.type === 'normal') pane.scrollBy(button * lines);
      else session.write(encode({ type: 'key', raw: button > 0 ? '\x1b[A' : '\x1b[B' }, term.modes).repeat(lines));
      return;
    }
    if (kind === 'press' && button === 0) this.#startSelection(pane, { x, y }, local, inner);
  }

  #startSelection(pane, at, local, inner) {
    const { term } = pane.session;
    const position = (e) => {
      const [x, y] = local(e);
      return { x, line: Math.max(0, term.buffer.active.baseY - pane.scroll) + y };
    };
    const anchor = position(at);
    const now = Date.now();
    const last = this.#lastClick;
    const double = now - last.time < DOUBLE_CLICK && last.x === at.x && last.y === at.y;
    this.#lastClick = { time: double ? 0 : now, ...at };
    if (double) {
      const word = new Selection(term, anchor);
      if (!word.selectWord()) return;
      pane.select(word);
      if (this.settings.get('copyOnSelect')) this.#copy(pane);
      return;
    }
    const { session } = pane;
    this.#drag = {
      move: (e) => {
        if (pane.session !== session) return; // It ended while selecting.
        if (!pane.selection && e.x === at.x && e.y === at.y) return;
        this.#lastClick = { time: 0 }; // A drag isn't the first half of a double-click.
        // Dragging past the edge scrolls.
        if (e.y < inner.y) pane.scrollBy(1);
        else if (e.y >= inner.y + inner.h) pane.scrollBy(-1);
        if (pane.selection) pane.selection.extend(position(e));
        else pane.select(new Selection(term, anchor, position(e)));
      },
      end: () => {
        if (pane.selection && this.settings.get('copyOnSelect')) this.#copy(pane);
      },
    };
  }

  #copy(pane) {
    this.#copyText(pane.selection.text());
  }

  #copyText(text) {
    if (!text.trim()) return;
    this.stdout.write(`\x1b]52;c;${Buffer.from(text).toString('base64')}\x07`);
    this.#say('Copied', 2000);
  }

  #scrollKey(token) {
    const { pane } = this.#active;
    const page = this.#inner(this.#active, pane.id).h - 1;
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
    const { pane } = this.#active;
    const direction = DIRECTIONS[key];
    if (key === 'c') this.#pick();
    else if (key === '?') this.#openHelp();
    else if (key === 'H') this.#openHistory();
    else if (key === 's') this.#openSettings();
    else if (key === 'q') this.#askQuit();
    else if (key === 'U') this.#askRestart();
    else if (key === 'b') {
      this.settings.step('sidebar', 1);
      this.#settingChanged('sidebar');
    } else if (/^[1-9]$/.test(key)) {
      const id = this.#active.order[key - 1];
      if (id !== undefined) this.#focus(id);
    } else if (key === 'o') this.#nextNeedingAttention();
    else if (key === 'w') {
      this.#dialog = new WorkspaceList({
        workspaces: this.#workspaces, active: this.#active, onDone: (ws) => this.#activate(ws),
      });
    } else if (key === 'N') this.#newWorkspace();
    else if (key === 'W') this.#renameWorkspace(this.#active);
    else if (key === 'D') this.#closeWorkspace(this.#active);
    else if (PANEL_KEYS[key]) this.#togglePanel(PANEL_KEYS[key]);
    else if (key === 't') {
      this.panel.visible = this.#panelArea() !== null;
      this.panel.toggleNote();
      if (!this.panel.focused) this.panel.leave();
      this.#arrange();
      this.#save();
    } else if (this.panel.focused && key === 'x') this.#closePanel();
    else if (this.panel.focused && key === 'z') {
      this.panel.wide = !this.panel.wide;
      this.#arrange();
    } else if (this.panel.focused && direction) {
      if (direction === 'left') this.#leavePanel();
      else this.panel.move(direction);
    } else if (!pane) return;
    else if (raw === this.settings.get('prefix')) pane.write(raw);
    else if (key === 'n') this.#renameSession(pane);
    else if (key === 'v') this.#pick('row');
    else if (key === '-') this.#pick('col');
    else if (key === 'x') this.#askClose(pane);
    else if (key === 'r') this.#mode = 'resize';
    else if (key === 'e') {
      if (pane.session?.term.buffer.active.baseY) this.#mode = 'scroll';
      else this.#say('Nothing to scroll back to. This program may have its own scrolling.');
    } else if (key === 'z') {
      this.#active.zoomed = !this.#active.zoomed;
      this.#arrange();
      this.#save();
    } else if (direction) {
      const id = layout.neighbour(this.#place().panes, pane.id, direction);
      if (id !== null) this.#focus(id);
      else if (direction === 'right' && this.panel.tab) this.panel.focused = true;
    }
  }

  #openHelp() {
    this.#dialog = new Help(this.settings.label('prefix'));
  }

  /** Opens the settings, on one of them if `key` says so. */
  #openSettings(key = null) {
    this.#dialog = new SettingsDialog(this.settings, {
      key,
      onChange: (changed) => this.#settingChanged(changed),
      onKeys: () => this.#openHelp(),
      onFile: (file) => this.#askToolPath(file),
    });
  }

  #askToolPath(key) {
    const { label, command } = SETTINGS[key];
    this.#dialog = new ToolPath({
      name: label,
      command,
      file: this.settings.get(key) || locateTool(command)?.file,
      onDone: (file) => {
        if (file !== null) {
          this.settings.set(key, file);
          this.#settingChanged(key);
        }
        this.#openSettings(key);
      },
    });
  }

  #settingChanged(key) {
    if (this.settings.error) this.#say(`Couldn't save the settings: ${this.settings.error}`);
    if (key === 'mouse') this.stdout.write(this.settings.get('mouse') ? MOUSE_ON : MOUSE_OFF);
    if (key === 'usageTab' && this.panel.tab === 'usage') this.#closePanel();
    if (key === 'bellWaiting' && this.settings.get(key)) this.alerts.play('waiting');
    if (key === 'bellDone' && this.settings.get(key)) this.alerts.play('done');
    if (key === 'kittyMode') setKittyMode(this.settings.get(key));
    if (key === 'topics') this.#findTopics();
    if (SETTINGS[key].type === 'file') setToolPaths(this.settings.toolPaths());
    if (key === 'theme' || key === 'accent') this.#setTheme();
    if (key === 'sidebar' || key === 'sidebarWidth' || key === 'panelWidth') this.#arrange();
    this.#draw();
  }

  #nextNeedingAttention() {
    const all = this.#workspaces.flatMap((ws) => ws.order.map((id) => ({ ws, pane: ws.panes.get(id) })));
    const at = all.findIndex(({ pane }) => pane === this.#active.pane);
    const next = [...all.slice(at + 1), ...all.slice(0, Math.max(0, at))];
    const found = next.find(({ pane }) => pane.status === 'waiting') ?? next.find(({ pane }) => pane.status === 'done');
    if (!found) {
      this.#say('No other session needs you');
      return;
    }
    this.#goTo(found.ws, found.pane);
  }

  /** Shows a session, in whichever workspace it is. */
  #goTo(ws, pane) {
    if (!this.#workspaces.includes(ws) || ws.panes.get(pane.id) !== pane) return; // It has just closed.
    // Set first: showing the workspace marks its focused session as seen.
    ws.focused = pane.id;
    if (ws !== this.#active) this.#activate(ws);
    this.#focus(pane.id);
  }

  /** Where the focused pane can be split: { places, dir }. `places` is null if there's nothing to ask. */
  #places(dir = null) {
    const { panes } = this.#place();
    const { focused, pane } = this.#active;
    const places = pane && { row: layout.canSplit(panes.get(focused), 'row'), col: layout.canSplit(panes.get(focused), 'col') };
    return {
      places: places?.row || places?.col ? places : null, // Without room here, another pane may have it.
      dir: dir ?? layout.bestSplit(panes, focused)?.dir,
    };
  }

  #openHistory() {
    const items = agents.filter((a) => a.history && locateTool(a.command))
      .flatMap((agent) => agent.history().map((c) => ({ agent, ...c }))).sort((a, b) => b.time - a.time);
    const find = ({ agent, id }) => {
      for (const ws of this.#workspaces) {
        for (const pane of ws.panes.values()) if (pane.agent === agent && pane.conversation === id) return { ws, pane };
      }
      return null;
    };
    for (const pane of this.#allPanes()) pane.follow();
    this.#dialog = new HistoryList({
      items,
      cwd: this.#active.pane?.cwd ?? this.#active.cwd,
      ...this.#places(),
      isHere: (item) => find(item) !== null,
      onDone: (item, dir) => {
        const here = find(item);
        if (here) this.#goTo(here.ws, here.pane);
        else this.#open(item.agent.id, item.cwd, dir, item.id);
      },
    });
  }

  #pick(dir = null) {
    const { pane } = this.#active;
    const spot = this.#places(dir);
    if (dir && pane && !spot.places) {
      this.#say('This pane is too small to split');
      return;
    }
    this.#dialog = new Picker({
      choices: [
        ...agents.map((a) => ({ id: a.id, name: a.name, installed: locateTool(a.command) !== null })),
        { id: 'shell', name: 'Shell', installed: true },
      ],
      cwd: pane?.cwd ?? this.#active.cwd,
      ...spot,
      onDone: (agent, cwd, where) => this.#open(agent, cwd, where),
    });
  }

  #askClose(pane) {
    const ws = this.#active;
    if (pane.status !== 'working') this.#remove(ws, pane);
    else this.#dialog = new Confirm(`${pane.name} is still working. Close it?`, () => this.#remove(ws, pane));
  }

  #askQuit() {
    const working = this.#allPanes().filter((p) => p.status === 'working').length;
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
    if (this.#frameTimer || this.#blocked || this.#quitting || !this.#active) return;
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
    const ws = this.#active;
    const { order } = ws;
    const { panes, dividers, handles } = this.#place();
    if (ws.zoomed && ws.focused !== null) {
      this.#drawPane(grid, ws.focused, this.#area(), order);
    } else {
      for (const d of dividers) for (let y = d.y; y < d.y + d.h; y++) grid.set(d.x, y, '│', this.#theme.main.border);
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
    if (!order.length && !this.#dialog) {
      const { x, w, h } = this.#area();
      const text = meow('No sessions. Press c to start one, or q to quit.');
      grid.text(x + Math.max(0, Math.floor((w - text.length) / 2)), Math.floor(h / 2), text, this.#theme.terminal.dim, w);
      drawCat(grid, this.#theme.terminal.text, { x, y: 0, w: Math.floor(w / 2) + 4, h: Math.floor(h / 2) - 1 });
    }
    if (this.#sidebarWidth) {
      drawSidebar(grid, {
        workspaces: this.#workspaces,
        active: ws,
        width: this.#sidebarWidth,
        height: rows - 1,
        theme: this.#theme.sidebar,
        waiting: this.settings.get('waitingList') ? waitingSessions(this.#workspaces) : [],
        reminder: this.settings.get('keyReminder') ? this.settings.label('prefix') : null,
      });
    }
    const area = this.#panelArea();
    this.panel.visible = area !== null;
    if (area) {
      if (this.panel.focused || area.covers) grid.cursor = null;
      this.#panelFollows();
      this.panel.draw(grid, this.#theme.main, area, !area.covers);
    }
    this.#drawFooter(grid, rows - 1);
    if (this.#dialog) {
      grid.cursor = null;
      this.#dialog.draw(grid, this.#theme.dialog);
    } else if (this.#mode === 'prefix') {
      grid.cursor = null;
      drawKeyMenu(grid, this.#theme.dialog, this.settings.label('prefix'));
    }
    return grid;
  }

  #drawPane(grid, id, rect, order) {
    const pane = this.#active.panes.get(id);
    const on = id === this.#active.focused && !this.panel.focused;
    const t = this.#theme.main;
    const { icon, style } = STATUS[pane.status];
    const label = meow(STATUS[pane.status].label);
    const right = rect.x + rect.w;
    for (let x = rect.x; x < right; x++) grid.set(x, rect.y, '─', on ? t.accent : t.border);
    let x = grid.text(rect.x, rect.y, ` ${order.indexOf(id) + 1} ${pane.name} `, on ? t.strongAccent : t.text, rect.w);
    const room = right - x - label.length - 5; // The status is worth more than the topic.
    if (pane.title !== pane.name && room > 8) x = grid.text(x, rect.y, `· ${fit(pane.title, room - 3)} `, on ? t.strong : t.text);
    x = grid.text(x, rect.y, label ? `${icon} ${label} ` : `${icon} `, t[style], Math.max(0, right - x));
    if (pane.scroll) x = grid.text(x, rect.y, `↑${pane.scroll} `, t.note, Math.max(0, right - x));
    if (right - x > 6) grid.text(x, rect.y, `${fit(pane.cwd, right - x - 1, true)} `, t.dim);

    const inner = { x: rect.x, y: rect.y + 1, w: rect.w, h: rect.h - 1 };
    grid.area(rect.x, rect.y, rect.w, 1, { type: 'session', id });
    if (inner.h < 1) return;
    grid.area(inner.x, inner.y, inner.w, inner.h, { type: 'pane', pane, inner });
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

  #drawFooter(grid, y) {
    const { pane } = this.#active;
    const hints = {
      normal: `${this.settings.label('prefix')} then ? for keys`,
      prefix: 'Press one of these keys · Esc to cancel',
      resize: 'RESIZE  arrows or hjkl to move the divider · Esc when done',
      scroll: `SCROLL  ${pane?.scroll ?? 0} lines back · arrows, PgUp, PgDn · Esc to return`,
    };
    const on = this.#mode !== 'normal';
    const t = on ? this.#theme.bar : this.#theme.sidebar;
    grid.fill(0, y, grid.cols, 1, t.text);
    const update = this.updates.ready && !this.#note && !on;
    const text = this.#note && !on ? this.#note : update ? `New version: click to restart, or ${this.settings.label('prefix')} U` : hints[this.#mode];
    grid.text(1, y, text, this.#note || update ? t.note : t.dim, grid.cols - 2);
    if (on) return;
    const gear = ' ⚙ Settings ';
    const x = grid.cols - gear.length;
    grid.text(x, y, gear, t.text);
    grid.area(0, y, x, 1, { type: update ? 'restart' : 'help' });
    grid.area(x, y, gear.length, 1, { type: 'settings' });
    if (this.#active.zoomed) grid.text(x - 8, y, ' ZOOMED ', t.strongAccent);
  }
}
