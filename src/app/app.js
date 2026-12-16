import { stopUsage } from '../agents/shared/usage.js';
import { Alerts } from '../system/alert.js';
import { isWindows } from '../system/platform.js';
import { lineKey } from '../terminal/editing-keys.js';
import { InputParser, encode, keyName } from '../terminal/input.js';
import { KEYS_OFF, KEYS_ON } from '../terminal/keys.js';
import { MOUSE_OFF, MOUSE_ON } from '../terminal/mouse.js';
import { setKittyMode } from '../ui/cats.js';
import { Panel } from '../ui/panel/index.js';
import { Commands, DIRECTIONS } from './commands.js';
import * as layout from './layout.js';
import { Placement } from './placement.js';
import { Pointer } from './pointer.js';
import { Renderer } from './renderer.js';
import { Updates } from './update.js';
import { Workspaces } from './workspaces.js';

const TOPICS_EVERY = 2000; // How often conversations are looked at for what they're about.
const UPDATES_EVERY = 3000; // How often kittmux's own code is looked at.
const TIMES_EVERY = 30_000; // How often the times in the waiting list are brought up to date.
// Alternate screen, reports of the window gaining or losing focus, marked pastes, no wheel-to-arrow translation, no automatic wrapping.
const ENTER = `\x1b[?1049h\x1b[?1004h\x1b[?2004h\x1b[?1007l\x1b[?7l\x1b]2;kittmux\x07${KEYS_ON}`;
const LEAVE = `${KEYS_OFF}${MOUSE_OFF}\x1b[0m\x1b[?7h\x1b[?1007h\x1b[?2004l\x1b[?1004l\x1b[?25h\x1b[?1049l`;

export class App {
  #view = { mode: 'normal', dialog: null }; // What's over the sessions. The mode is normal, prefix, resize or scroll.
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
        release: () => this.pointer.release(),
        normal: () => { this.#view.mode = 'normal'; },
      },
    });
    this.renderer = new Renderer({
      stdout, settings, workspaces: this.workspaces, view: this.#view, placement: this.placement, panel: this.panel, updates: this.updates,
      onFrame: () => this.workspaces.updatePanel(),
    });
    const parts = {
      stdout, settings, placement: this.placement, renderer: this.renderer, workspaces: this.workspaces, panel: this.panel, view: this.#view,
    };
    this.commands = new Commands({
      ...parts,
      alerts: this.alerts,
      updates: this.updates,
      quit: () => this.quit(),
      restart: () => {
        this.restart = true;
        this.quit();
      },
    });
    this.pointer = new Pointer({ ...parts, commands: this.commands });
  }

  /** Runs until the user quits. `open` is a tool to start straight away. */
  async run({ state = null, note = '', open = null, cwd = process.cwd() }) {
    const { stdin, stdout } = this;
    const parser = new InputParser((token) => this.#input(token));
    const onInput = (data) => parser.push(data);
    const onResize = () => {
      this.pointer.release();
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
      else if (!this.workspaces.active.panes.size) this.commands.pick();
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
      this.pointer.close();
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
      this.pointer.input(token);
      this.renderer.draw();
      return;
    }
    if (this.#view.dialog) {
      const dialog = this.#view.dialog;
      // The dialog may open another one, so only clear it if it's still this one.
      if (dialog.input(token) && this.#view.dialog === dialog) this.#view.dialog = null;
    } else if (this.#view.mode === 'prefix') {
      this.#view.mode = 'normal';
      if (token.type === 'key') this.commands.run(token.raw);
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
    if (this.#view.dialog) this.pointer.release();
    this.renderer.draw();
  }

  #send(token) {
    const { pane } = this.workspaces.active;
    if (this.panel.focused) {
      this.panel.input(token);
      if (!this.panel.focused) this.commands.leavePanel();
      return;
    }
    if (!pane) {
      if (token.type === 'key') this.commands.run(token.raw); // Nothing is open, so skip the command key.
    } else if (pane.session) {
      if (pane.selection && (token.edit?.do === 'copy' || (token.raw === '\x03' && !this.settings.get('copyOnSelect')))) {
        this.renderer.copy(pane.selection.text());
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
}
