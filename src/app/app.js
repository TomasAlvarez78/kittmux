import { agents } from '../agents/index.js';
import { stopUsage } from '../agents/shared/usage.js';
import { Alerts } from '../system/alert.js';
import { isWindows } from '../system/platform.js';
import { SETTINGS } from '../system/settings.js';
import { locateTool, setToolPaths } from '../system/tools.js';
import { lineKey } from '../terminal/editing-keys.js';
import { InputParser, encode, keyName } from '../terminal/input.js';
import { KEYS_OFF, KEYS_ON } from '../terminal/keys.js';
import { MOUSE_OFF, MOUSE_ON, encodeMouse } from '../terminal/mouse.js';
import { Selection } from '../terminal/selection.js';
import { setKittyMode } from '../ui/cats.js';
import {
  Confirm, Help, HistoryList, Picker, SettingsDialog, ToolPath, WorkspaceForm, WorkspaceList,
} from '../ui/dialogs/index.js';
import { Panel } from '../ui/panel/index.js';
import * as layout from './layout.js';
import { MIN_PANES, Placement } from './placement.js';
import { Renderer } from './renderer.js';
import { Updates } from './update.js';
import { Workspaces } from './workspaces.js';

const RESIZE_DELAY = 60; // Programs redraw on every resize, so don't pass on each step of a drag.
const DOUBLE_CLICK = 400;
const TOPICS_EVERY = 2000; // How often conversations are looked at for what they're about.
const UPDATES_EVERY = 3000; // How often kittmux's own code is looked at.
const TIMES_EVERY = 30_000; // How often the times in the waiting list are brought up to date.
const PANEL_KEYS = { f: 'files', p: 'plan', m: 'prompts', u: 'usage' };
const DIRECTIONS = {
  h: 'left', j: 'down', k: 'up', l: 'right', left: 'left', down: 'down', up: 'up', right: 'right',
};
// Alternate screen, reports of the window gaining or losing focus, marked pastes, no wheel-to-arrow translation, no automatic wrapping.
const ENTER = `\x1b[?1049h\x1b[?1004h\x1b[?2004h\x1b[?1007l\x1b[?7l\x1b]2;kittmux\x07${KEYS_ON}`;
const LEAVE = `${KEYS_OFF}${MOUSE_OFF}\x1b[0m\x1b[?7h\x1b[?1007h\x1b[?2004l\x1b[?1004l\x1b[?25h\x1b[?1049l`;

export class App {
  #view = { mode: 'normal', dialog: null }; // What's over the sessions. The mode is normal, prefix, resize or scroll.
  #drag = null; // What the mouse button is holding: a divider, a selection or a program.
  #lastClick = { time: 0 };
  #resizeTimer = null;
  #timesTimer = null;
  #topicsTimer = null;
  #updatesTimer = null;
  #quitting = null;
  #crash = null;
  #done = Promise.withResolvers();

  constructor({ store, settings, stdin = process.stdin, stdout = process.stdout }) {
    this.store = store;
    this.settings = settings;
    this.stdin = stdin;
    this.stdout = stdout;
    this.alerts = new Alerts(stdout);
    this.updates = new Updates();
    setKittyMode(settings.get('kittyMode'));
    this.restart = false; // Whether to start again after it ends.
    this.panel = new Panel({ settings, store, onChange: () => this.renderer.draw(), onCopy: (text) => this.renderer.copy(text) });
    this.placement = new Placement({ settings, stdout, panel: this.panel });
    this.workspaces = new Workspaces({
      store, settings, placement: this.placement, panel: this.panel, alerts: this.alerts,
      hooks: {
        say: (text, ms) => this.renderer.say(text, ms),
        draw: () => this.renderer.draw(),
        copied: (data) => stdout.write(`\x1b]52;${data}\x07`),
        release: () => this.#cancelDrag(),
        normal: () => { this.#view.mode = 'normal'; },
      },
    });
    this.renderer = new Renderer({
      stdout, settings, workspaces: this.workspaces, view: this.#view, placement: this.placement, panel: this.panel, updates: this.updates,
      onFrame: () => this.workspaces.updatePanel(),
    });
  }

  /** Runs until the user quits. `open` is a tool to start straight away. */
  async run({ state = null, note = '', open = null, cwd = process.cwd() }) {
    const { stdin, stdout } = this;
    const parser = new InputParser((token) => this.#input(token));
    const onInput = (data) => parser.push(data);
    const onResize = () => {
      this.#cancelDrag();
      this.renderer.reset();
      this.workspaces.arrange();
    };
    const onDrain = () => this.renderer.resume();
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
      if (note) this.renderer.say(note, 10_000);
      const saved = state ?? { active: 1, workspaces: [{ id: 1, name: 'Main', cwd }] };
      for (const w of saved.workspaces) this.workspaces.add(w);
      this.panel.restore(saved.panel);
      this.workspaces.activate(this.workspaces.list.find((w) => w.id === saved.active) ?? this.workspaces.list[0]);
      if (open) this.workspaces.open(open, cwd);
      else if (!this.workspaces.active.panes.size) this.#pick();
      this.renderer.draw();
      this.#timesTimer = setInterval(() => this.placement.sidebarWidth && this.settings.get('waitingList') && this.renderer.draw(), TIMES_EVERY);
      this.#topicsTimer = setInterval(() => this.workspaces.findTopics() && this.renderer.draw(), TOPICS_EVERY);
      // Without saving, a restart would lose the sessions.
      if (this.store?.locked) this.#updatesTimer = setInterval(() => this.updates.look() && this.renderer.draw(), UPDATES_EVERY);
      await this.#done.promise;
    } finally {
      const unsaved = this.panel.finish();
      stopUsage();
      clearInterval(this.#timesTimer);
      clearInterval(this.#topicsTimer);
      clearInterval(this.#updatesTimer);
      this.renderer.close();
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
    this.#quitting ??= this.workspaces.quit().finally(() => this.#done.resolve());
    this.renderer.stop();
    return this.#quitting;
  }

  /** Starts the new version, if there's one and it works. Sessions are saved and opened again. */
  async #askRestart() {
    if (!this.updates.ready) {
      this.renderer.say('This is already the newest version on this computer');
      return;
    }
    this.renderer.say('Checking the new version…', 30_000);
    const problem = await this.updates.problem();
    if (this.#quitting) return;
    this.renderer.say(problem || 'The new version is ready', problem ? 15_000 : 1);
    if (problem || this.#view.dialog) return;
    const go = () => {
      this.restart = true;
      this.quit();
    };
    const working = this.workspaces.allPanes().filter((p) => p.status === 'working').length;
    const shells = this.workspaces.allPanes().some((p) => p.status === 'shell' && p.session);
    const stops = [working && `${working} ${working === 1 ? 'session that\'s' : 'sessions that are'} working`, shells && 'what runs in the shells'].filter(Boolean);
    if (stops.length) this.#view.dialog = new Confirm(`Restart? It stops ${stops.join(' and ')}.`, go);
    else go();
    this.renderer.draw();
  }

  // ---- Workspaces and sessions ----

  #newWorkspace() {
    this.#view.dialog = new WorkspaceForm({
      title: 'New workspace',
      cwd: this.workspaces.active.cwd,
      onDone: (name, cwd) => {
        const id = Math.max(...this.workspaces.list.map((w) => w.id)) + 1;
        this.workspaces.activate(this.workspaces.add({ id, name, cwd }));
        this.#pick();
      },
    });
  }

  #renameWorkspace(ws) {
    this.#view.dialog = new WorkspaceForm({
      title: 'Rename workspace',
      name: ws.name,
      onDone: (name) => {
        ws.name = name;
        this.workspaces.save();
      },
    });
  }

  #renameSession(pane) {
    this.#view.dialog = new WorkspaceForm({
      title: `Name this ${pane.name} session`,
      name: pane.label,
      hint: 'Enter to save · Empty for the automatic name · Esc to cancel',
      onDone: (name) => {
        pane.label = name;
        this.workspaces.save();
      },
    });
  }

  #closeWorkspace(ws) {
    if (this.workspaces.list.length === 1) {
      this.renderer.say('This is the only workspace, so it can\'t be closed');
      return;
    }
    const close = () => this.workspaces.close(ws);
    const n = ws.panes.size;
    if (!n) close();
    else this.#view.dialog = new Confirm(`Close ${ws.name} and its ${n === 1 ? 'session' : `${n} sessions`}?`, close);
  }

  // ---- Input ----

  #input(token) {
    if (this.#quitting) return;
    if (token.type === 'osc') {
      const m = /^(10|11);(rgb:[0-9a-fA-F/]+)$/.exec(token.data);
      if (m) this.workspaces.colors[m[1]] = m[2];
      return;
    }
    if (token.raw === '\x1b[I' || token.raw === '\x1b[O') {
      this.workspaces.inFront = token.raw === '\x1b[I';
      return;
    }
    if (!this.workspaces.active) return; // Still starting.
    if (token.type === 'mouse') {
      this.#mouse(token);
      this.renderer.draw();
      return;
    }
    if (this.#view.dialog) {
      const dialog = this.#view.dialog;
      // The dialog may open another one, so only clear it if it's still this one.
      if (dialog.input(token) && this.#view.dialog === dialog) this.#view.dialog = null;
    } else if (this.#view.mode === 'prefix') {
      this.#view.mode = 'normal';
      if (token.type === 'key') this.#command(token.raw);
    } else if (token.raw === this.settings.get('prefix')) {
      const { pane } = this.workspaces.active;
      if (pane) pane.scroll = 0;
      this.#view.mode = 'prefix';
    } else if (this.#view.mode === 'resize') {
      const direction = DIRECTIONS[keyName(token.raw)];
      if (direction) {
        const ws = this.workspaces.active;
        ws.tree = layout.resize(ws.tree, ws.focused, direction);
        this.workspaces.arrange();
      } else {
        this.#view.mode = 'normal';
        this.workspaces.save();
      }
    } else if (this.#view.mode === 'scroll') {
      this.#scrollKey(token);
    } else {
      this.#send(token);
    }
    if (this.#view.dialog) this.#cancelDrag();
    this.renderer.draw();
  }

  #send(token) {
    const { pane } = this.workspaces.active;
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
      this.workspaces.start(this.workspaces.active, pane, { resume: pane.conversation !== null, shared: true });
      this.workspaces.save();
    }
  }

  // ---- Side panel ----

  /** Opens a tab, or closes the panel if that tab is already open. */
  #togglePanel(tab) {
    if (tab === 'usage' && !this.settings.get('usageTab')) {
      this.renderer.say('The Usage tab is switched off in Settings');
      return;
    }
    this.workspaces.followPanel();
    if (this.panel.tab === tab && this.placement.panelArea()) this.panel.close();
    else this.panel.show(tab);
    this.workspaces.arrange();
    this.workspaces.save();
  }

  #closePanel() {
    this.panel.close();
    this.workspaces.arrange();
    this.workspaces.save();
  }

  /** Back to the session. */
  #leavePanel() {
    this.panel.leave();
    this.workspaces.arrange();
  }

  #dragPanel(from) {
    const finish = () => {
      if (this.placement.panelWidth === null) return;
      this.settings.set('panelWidth', this.placement.panelWidth);
      this.placement.panelWidth = null;
      this.workspaces.arrange();
    };
    this.#drag = {
      move: (e) => {
        if (this.placement.panelWidth === null && e.x === from.x) return;
        const { min, max } = SETTINGS.panelWidth;
        const room = this.stdout.columns - this.placement.sidebarWidth - MIN_PANES;
        this.placement.panelWidth = Math.max(min, Math.min(max, room, this.stdout.columns - e.x));
        this.#resizeTimer ??= setTimeout(() => {
          this.#resizeTimer = null;
          this.workspaces.arrange();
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
    const target = this.renderer.hit(x, y);
    if (!target) return;
    if (this.#view.dialog) this.#mouseInDialog(event, target);
    else if (target.type === 'pane') this.#mouseInPane(event, target);
    else if (target.type === 'panel') {
      if (kind === 'press') this.#view.mode = 'normal';
      const { tab } = this.panel;
      this.#drag = this.panel.mouse(event, target);
      if (this.panel.tab === tab) return;
      this.workspaces.arrange();
      this.workspaces.save();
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
    const dialog = this.#view.dialog;
    let close = false;
    if (kind === 'wheel') dialog.input({ type: 'key', raw: button > 0 ? '\x1b[A' : '\x1b[B' });
    else if (kind !== 'press' || button !== 0) return;
    else if (target.type === 'outside') close = true;
    else if (target.value !== undefined) close = dialog.click(target.value);
    if (close && this.#view.dialog === dialog) this.#view.dialog = null;
  }

  #click({ x, y }, { type, workspace, pane, id, handle, raw }) {
    const ws = this.workspaces.active;
    this.#view.mode = 'normal';
    if (type === 'workspace') {
      if (workspace !== ws) this.workspaces.activate(workspace);
    } else if (type === 'newWorkspace') this.#newWorkspace();
    else if (type === 'waiting') this.workspaces.goTo(workspace, pane);
    else if (type === 'session') this.workspaces.focus(id);
    else if (type === 'newSession') this.#pick();
    else if (type === 'history') this.#openHistory();
    else if (type === 'settings') this.#openSettings();
    else if (type === 'restart') this.#askRestart();
    else if (type === 'help') this.#openHelp();
    else if (type === 'key' && raw) this.#command(raw);
    if (!handle) return;
    if (id !== undefined) this.workspaces.focus(id);
    let moved = false;
    const finish = () => {
      if (!moved) return;
      this.workspaces.arrange();
      this.workspaces.save();
    };
    this.#drag = {
      move: (e) => {
        moved ||= e.x !== x || e.y !== y;
        if (!moved) return;
        ws.tree = layout.drag(ws.tree, handle, e.x, e.y);
        this.#resizeTimer ??= setTimeout(() => {
          this.#resizeTimer = null;
          this.workspaces.arrange();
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
      this.#view.mode = 'normal';
      this.workspaces.focus(pane.id);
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
    this.renderer.copy(pane.selection.text());
  }

  #scrollKey(token) {
    const { pane } = this.workspaces.active;
    const page = this.placement.inner(this.workspaces.active, pane.id).h - 1;
    const moves = {
      up: 1, k: 1, down: -1, j: -1, pageup: page, pagedown: -page, home: Infinity, end: -Infinity, g: Infinity, G: -Infinity,
    };
    const lines = moves[keyName(token.raw)];
    if (lines) pane.scrollBy(lines);
    else {
      pane.scroll = 0;
      this.#view.mode = 'normal';
    }
  }

  #command(raw) {
    const key = keyName(raw);
    const { pane } = this.workspaces.active;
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
      const id = this.workspaces.active.order[key - 1];
      if (id !== undefined) this.workspaces.focus(id);
    } else if (key === 'o') this.workspaces.goToNext();
    else if (key === 'w') {
      this.#view.dialog = new WorkspaceList({
        workspaces: this.workspaces.list, active: this.workspaces.active, onDone: (ws) => this.workspaces.activate(ws),
      });
    } else if (key === 'N') this.#newWorkspace();
    else if (key === 'W') this.#renameWorkspace(this.workspaces.active);
    else if (key === 'D') this.#closeWorkspace(this.workspaces.active);
    else if (PANEL_KEYS[key]) this.#togglePanel(PANEL_KEYS[key]);
    else if (key === 't') {
      this.panel.visible = this.placement.panelArea() !== null;
      this.panel.toggleNote();
      if (!this.panel.focused) this.panel.leave();
      this.workspaces.arrange();
      this.workspaces.save();
    } else if (this.panel.focused && key === 'x') this.#closePanel();
    else if (this.panel.focused && key === 'z') {
      this.panel.wide = !this.panel.wide;
      this.workspaces.arrange();
    } else if (this.panel.focused && direction) {
      if (direction === 'left') this.#leavePanel();
      else this.panel.move(direction);
    } else if (!pane) return;
    else if (raw === this.settings.get('prefix')) pane.write(raw);
    else if (key === 'n') this.#renameSession(pane);
    else if (key === 'v') this.#pick('row');
    else if (key === '-') this.#pick('col');
    else if (key === 'x') this.#askClose(pane);
    else if (key === 'r') this.#view.mode = 'resize';
    else if (key === 'e') {
      if (pane.session?.term.buffer.active.baseY) this.#view.mode = 'scroll';
      else this.renderer.say('Nothing to scroll back to. This program may have its own scrolling.');
    } else if (key === 'z') {
      this.workspaces.active.zoomed = !this.workspaces.active.zoomed;
      this.workspaces.arrange();
      this.workspaces.save();
    } else if (direction) {
      const id = layout.neighbour(this.placement.place(this.workspaces.active).panes, pane.id, direction);
      if (id !== null) this.workspaces.focus(id);
      else if (direction === 'right' && this.panel.tab) this.panel.focused = true;
    }
  }

  #openHelp() {
    this.#view.dialog = new Help(this.settings.label('prefix'));
  }

  /** Opens the settings, on one of them if `key` says so. */
  #openSettings(key = null) {
    this.#view.dialog = new SettingsDialog(this.settings, {
      key,
      onChange: (changed) => this.#settingChanged(changed),
      onKeys: () => this.#openHelp(),
      onFile: (file) => this.#askToolPath(file),
    });
  }

  #askToolPath(key) {
    const { label, command } = SETTINGS[key];
    this.#view.dialog = new ToolPath({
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
    if (this.settings.error) this.renderer.say(`Couldn't save the settings: ${this.settings.error}`);
    if (key === 'mouse') this.stdout.write(this.settings.get('mouse') ? MOUSE_ON : MOUSE_OFF);
    if (key === 'usageTab' && this.panel.tab === 'usage') this.#closePanel();
    if (key === 'bellWaiting' && this.settings.get(key)) this.alerts.play('waiting');
    if (key === 'bellDone' && this.settings.get(key)) this.alerts.play('done');
    if (key === 'kittyMode') setKittyMode(this.settings.get(key));
    if (key === 'topics') this.workspaces.findTopics();
    if (SETTINGS[key].type === 'file') setToolPaths(this.settings.toolPaths());
    if (key === 'theme' || key === 'accent') this.renderer.setTheme();
    if (key === 'sidebar' || key === 'sidebarWidth' || key === 'panelWidth') this.workspaces.arrange();
    this.renderer.draw();
  }

  /** Where the focused pane can be split: { places, dir }. `places` is null if there's nothing to ask. */
  #places(dir = null) {
    const { panes } = this.placement.place(this.workspaces.active);
    const { focused, pane } = this.workspaces.active;
    const places = pane && { row: layout.canSplit(panes.get(focused), 'row'), col: layout.canSplit(panes.get(focused), 'col') };
    return {
      places: places?.row || places?.col ? places : null, // Without room here, another pane may have it.
      dir: dir ?? layout.bestSplit(panes, focused)?.dir,
    };
  }

  #openHistory() {
    const items = agents.filter((a) => a.history && locateTool(a.command))
      .flatMap((agent) => agent.history().map((c) => ({ agent, ...c }))).sort((a, b) => b.time - a.time);
    const find = ({ agent, id }) => this.workspaces.find(agent, id);
    for (const pane of this.workspaces.allPanes()) pane.follow();
    this.#view.dialog = new HistoryList({
      items,
      cwd: this.workspaces.active.pane?.cwd ?? this.workspaces.active.cwd,
      ...this.#places(),
      isHere: (item) => find(item) !== null,
      onDone: (item, dir) => {
        const here = find(item);
        if (here) this.workspaces.goTo(here.ws, here.pane);
        else this.workspaces.open(item.agent.id, item.cwd, dir, item.id);
      },
    });
  }

  #pick(dir = null) {
    const { pane } = this.workspaces.active;
    const spot = this.#places(dir);
    if (dir && pane && !spot.places) {
      this.renderer.say('This pane is too small to split');
      return;
    }
    this.#view.dialog = new Picker({
      choices: [
        ...agents.map((a) => ({ id: a.id, name: a.name, installed: locateTool(a.command) !== null })),
        { id: 'shell', name: 'Shell', installed: true },
      ],
      cwd: pane?.cwd ?? this.workspaces.active.cwd,
      ...spot,
      onDone: (agent, cwd, where) => this.workspaces.open(agent, cwd, where),
    });
  }

  #askClose(pane) {
    const ws = this.workspaces.active;
    if (pane.status !== 'working') this.workspaces.remove(ws, pane);
    else this.#view.dialog = new Confirm(`${pane.name} is still working. Close it?`, () => this.workspaces.remove(ws, pane));
  }

  #askQuit() {
    const working = this.workspaces.allPanes().filter((p) => p.status === 'working').length;
    if (!working) this.quit();
    else {
      const who = working === 1 ? '1 session is' : `${working} sessions are`;
      this.#view.dialog = new Confirm(`${who} still working and will stop. Quit?`, () => this.quit());
    }
  }
}
