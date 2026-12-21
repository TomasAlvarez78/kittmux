import { agents } from '../agents/index.js';
import { FANCY_COLOURS, SETTINGS } from '../system/settings.js';
import { locateTool, setToolPaths } from '../system/tools.js';
import { keyName } from '../terminal/input.js';
import { MOUSE_OFF, MOUSE_ON } from '../terminal/mouse.js';
import { setKittyMode } from '../ui/cats.js';
import {
  COLOURS_ROW, Confirm, Help, HistoryList, Picker, SettingsDialog, ToolPath, WorkspaceForm, WorkspaceList,
} from '../ui/dialogs/index.js';
import * as layout from './layout.js';

const PANEL_KEYS = { f: 'files', p: 'plan', m: 'prompts', a: 'agents', u: 'usage' };
/** The keys that mean a direction. */
export const DIRECTIONS = {
  h: 'left', j: 'down', k: 'up', l: 'right', left: 'left', down: 'down', up: 'up', right: 'right',
};

/**
 * What the user can ask kittmux to do, with a key after the command key or with a click. It keeps
 * nothing itself: it asks the other parts. `quit()` ends kittmux and `restart()` starts it again.
 */
export class Commands {
  constructor({ stdout, settings, alerts, updates, placement, renderer, workspaces, panel, view, quit, restart }) {
    this.stdout = stdout;
    this.settings = settings;
    this.alerts = alerts;
    this.updates = updates;
    this.placement = placement;
    this.renderer = renderer;
    this.workspaces = workspaces;
    this.panel = panel;
    this.view = view;
    this.quit = quit;
    this.restart = restart;
  }

  /** Does what a key pressed after the command key says. */
  run(raw) {
    const key = keyName(raw);
    const { pane } = this.workspaces.active;
    const direction = DIRECTIONS[key];
    if (key === 'c') this.pick();
    else if (key === '?') this.openHelp();
    else if (key === 'H') this.openHistory();
    else if (key === 's') this.openSettings();
    else if (key === 'q') this.#askQuit();
    else if (key === 'U') this.askRestart();
    else if (key === 'b') {
      this.settings.step('sidebar', 1);
      this.#settingChanged('sidebar');
    } else if (/^[1-9]$/.test(key)) {
      const id = this.workspaces.active.order[key - 1];
      if (id !== undefined) this.workspaces.focus(id);
    } else if (key === 'o') this.workspaces.goToNext();
    else if (key === 'w') {
      this.view.dialog = new WorkspaceList({
        workspaces: this.workspaces.list, active: this.workspaces.active, onDone: (ws) => this.workspaces.activate(ws),
      });
    } else if (key === 'N') this.newWorkspace();
    else if (key === 'W') this.#renameWorkspace(this.workspaces.active);
    else if (key === 'D') this.#closeWorkspace(this.workspaces.active);
    else if (PANEL_KEYS[key]) this.#togglePanel(PANEL_KEYS[key]);
    else if (key === 't') {
      this.workspaces.updatePanel();
      this.workspaces.followPanel();
      this.panel.toggleNote();
      if (!this.panel.focused) this.panel.leave();
      this.workspaces.arrange();
      this.workspaces.save();
    } else if (this.panel.focused && key === 'x') this.#closePanel();
    else if (this.panel.focused && key === 'z') {
      this.panel.wide = !this.panel.wide;
      this.workspaces.arrange();
    } else if (this.panel.focused && direction) {
      if (direction === 'left') this.leavePanel();
      else this.panel.move(direction);
    } else if (!pane) return;
    else if (raw === this.settings.get('prefix')) pane.write(raw);
    else if (key === 'n') this.#renameSession(pane);
    else if (key === 'v') this.pick('row');
    else if (key === '-') this.pick('col');
    else if (key === 'x') this.#askClose(pane);
    else if (key === 'r') this.view.mode = 'resize';
    else if (key === 'e') {
      if (pane.session?.term.buffer.active.baseY) this.view.mode = 'scroll';
      else this.renderer.say('Nothing to scroll back to. This program may have its own scrolling.');
    } else if (key === 'z') {
      this.workspaces.toggleZoom();
    } else if (direction) {
      const id = layout.neighbour(this.placement.place(this.workspaces.active).panes, pane.id, direction);
      if (id !== null) this.workspaces.focus(id);
      else if (direction === 'right' && this.panel.tab) this.panel.focused = true;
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
  leavePanel() {
    this.panel.leave();
    this.workspaces.arrange();
  }

  // ---- Workspaces and sessions ----

  newWorkspace() {
    this.view.dialog = new WorkspaceForm({
      title: 'New workspace',
      cwd: this.workspaces.active.cwd,
      onDone: (name, cwd) => {
        const id = Math.max(...this.workspaces.list.map((w) => w.id)) + 1;
        this.workspaces.activate(this.workspaces.add({ id, name, cwd }));
        this.pick();
      },
    });
  }

  #renameWorkspace(ws) {
    this.view.dialog = new WorkspaceForm({
      title: 'Rename workspace',
      name: ws.name,
      onDone: (name) => {
        this.workspaces.renameWorkspace(ws, name);
      },
    });
  }

  #renameSession(pane) {
    this.view.dialog = new WorkspaceForm({
      title: `Name this ${pane.name} session`,
      name: pane.label,
      hint: 'Enter to save · Empty for the automatic name · Esc to cancel',
      onDone: (name) => {
        this.workspaces.renameSession(pane, name);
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
    else this.view.dialog = new Confirm(`Close ${ws.name} and its ${n === 1 ? 'session' : `${n} sessions`}?`, close);
  }

  // ---- Other windows ----

  openHelp() {
    this.view.dialog = new Help(this.settings.label('prefix'));
  }

  /** Opens the settings, on one of them if `key` says so. */
  openSettings(key = null) {
    this.view.dialog = new SettingsDialog(this.settings, {
      key,
      onChange: (changed) => this.#settingChanged(changed),
      onKeys: () => this.openHelp(),
      onFile: (file) => this.#askToolPath(file),
      onColours: () => this.#openColours(),
    });
  }

  /** The Fancy colours, in a submenu of Settings. Esc goes back to Settings, on its row. */
  #openColours() {
    this.view.dialog = new SettingsDialog(this.settings, {
      section: FANCY_COLOURS,
      onChange: (changed) => this.#settingChanged(changed),
      onBack: () => this.openSettings(COLOURS_ROW),
    });
  }

  #askToolPath(key) {
    const { label, command } = SETTINGS[key];
    this.view.dialog = new ToolPath({
      name: label,
      command,
      file: this.settings.get(key) || locateTool(command)?.file,
      onDone: (file) => {
        if (file !== null) {
          this.settings.set(key, file);
          this.#settingChanged(key);
        }
        this.openSettings(key);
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
    if (key === 'theme' || key === 'accent' || SETTINGS[key].section === FANCY_COLOURS) this.renderer.setTheme();
    if (['sidebar', 'sidebarWidth', 'panelWidth', 'style'].includes(key)) this.workspaces.arrange();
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

  openHistory() {
    const items = agents.filter((a) => a.history && locateTool(a.command))
      .flatMap((agent) => agent.history().map((c) => ({ agent, ...c }))).sort((a, b) => b.time - a.time);
    const find = ({ agent, id }) => this.workspaces.find(agent, id);
    for (const pane of this.workspaces.allPanes()) pane.follow();
    this.view.dialog = new HistoryList({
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

  /** Asks what to start. `dir` splits the focused pane that way. */
  pick(dir = null) {
    const { pane } = this.workspaces.active;
    const spot = this.#places(dir);
    if (dir && pane && !spot.places) {
      this.renderer.say('This pane is too small to split');
      return;
    }
    this.view.dialog = new Picker({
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
    else this.view.dialog = new Confirm(`${pane.name} is still working. Close it?`, () => this.workspaces.remove(ws, pane));
  }

  #askQuit() {
    const working = this.workspaces.allPanes().filter((p) => p.status === 'working').length;
    if (!working) this.quit();
    else {
      const who = working === 1 ? '1 session is' : `${working} sessions are`;
      this.view.dialog = new Confirm(`${who} still working and will stop. Quit?`, () => this.quit());
    }
  }

  /** Starts the new version, if there's one and it works. Sessions are saved and opened again. */
  async askRestart() {
    if (!this.updates.ready) {
      this.renderer.say('This is already the newest version on this computer');
      return;
    }
    this.renderer.say('Checking the new version…', 30_000);
    const problem = await this.updates.problem();
    if (this.workspaces.closing) return;
    this.renderer.say(problem || 'The new version is ready', problem ? 15_000 : 1);
    if (problem || this.view.dialog) return;
    const working = this.workspaces.allPanes().filter((p) => p.status === 'working').length;
    const shells = this.workspaces.allPanes().some((p) => p.status === 'shell' && p.session);
    const stops = [working && `${working} ${working === 1 ? 'session that\'s' : 'sessions that are'} working`, shells && 'what runs in the shells'].filter(Boolean);
    if (stops.length) this.view.dialog = new Confirm(`Restart? It stops ${stops.join(' and ')}.`, () => this.restart());
    else this.restart();
    this.renderer.draw();
  }
}
