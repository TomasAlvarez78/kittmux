import { meow } from '../ui/cats.js';
import * as layout from './layout.js';
import { Workspace } from './workspace.js';

/**
 * The workspaces and their sessions: which there are, which one is active, and saving them.
 * `hooks` is how it reaches the rest of the window:
 *   say(text, ms), draw()  as in renderer.js
 *   copied(data)           a program put something in the clipboard
 *   release()              lets go of what the mouse is dragging, because the screen is about to change
 *   normal()               goes back to the normal mode, because another session is active
 */
export class Workspaces {
  list = [];
  active = null;
  inFront = true; // Whether this window has the keyboard, as far as the terminal says.
  colors = {}; // The real terminal's, for the tools that ask.
  closing = false; // Whether kittmux is ending.

  constructor({ store, settings, placement, panel, alerts, hooks }) {
    this.store = store;
    this.settings = settings;
    this.placement = placement;
    this.panel = panel;
    this.alerts = alerts;
    this.hooks = hooks;
  }

  allPanes() {
    return this.list.flatMap((w) => [...w.panes.values()]);
  }

  /** Whether another session has the same tool and folder. */
  isShared(pane) {
    return this.allPanes().some((p) => p !== pane && p.agent && p.agent === pane?.agent && p.cwd === pane.cwd);
  }

  /** Adds a workspace, new or saved, without showing it. */
  add(saved) {
    const ws = new Workspace(saved);
    this.list.push(ws);
    for (const pane of ws.panes.values()) this.#track(ws, pane);
    return ws;
  }

  /** Shows a workspace. Its sessions start the first time. */
  activate(ws) {
    this.hooks.release();
    this.active = ws;
    this.hooks.normal();
    this.#updateFocus();
    if (!ws.started) {
      ws.started = true;
      for (const pane of ws.panes.values()) {
        const shared = this.isShared(pane);
        this.start(ws, pane, { resume: pane.conversation !== null, shared });
        if (shared && pane.agent?.sharedHint) this.hooks.say(pane.agent.sharedHint, 10_000);
      }
    }
    this.arrange();
    this.save();
  }

  /** Closes a workspace and its sessions. There must be another one left. */
  close(ws) {
    const i = this.list.indexOf(ws);
    this.list.splice(i, 1);
    for (const pane of ws.panes.values()) pane.close();
    if (ws === this.active) this.activate(this.list[Math.min(i, this.list.length - 1)]);
    else this.save();
  }

  renameWorkspace(ws, name) {
    ws.name = name;
    this.save();
  }

  /** Gives a session the user's own name. An empty one brings the automatic name back. */
  renameSession(pane, name) {
    pane.label = name;
    this.save();
  }

  /** Shows only the focused session, or all of them again. */
  toggleZoom() {
    this.active.zoomed = !this.active.zoomed;
    this.arrange();
    this.save();
  }

  /** Names the sessions by what they're about, and finds how full their context is. Returns whether either changed. */
  findTopics() {
    const on = this.settings.get('topics');
    return this.allPanes().map((pane) => pane.findTopic(on, this.isShared(pane))).includes(true);
  }

  #track(ws, pane) {
    pane.on('change', () => this.hooks.draw());
    pane.on('clipboard', (data) => this.hooks.copied(data));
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
      this.hooks.say(`${pane.name}: nothing to resume, so a new conversation was started`);
      this.save();
    });
    pane.on('switched', () => this.save());
    pane.on('finished', () => this.remove(ws, pane));
  }

  /** Tells the user about a session they aren't looking at. Never says what's in it. */
  #notify(ws, pane, what) {
    const waiting = what === 'waiting';
    if (!this.settings.get(waiting ? 'notifyWaiting' : 'notifyDone')) return;
    const area = this.placement.panelArea();
    const onScreen = ws === this.active && (!ws.zoomed || ws.focused === pane.id) && !area?.covers;
    if (this.inFront && onScreen) return;
    this.alerts.notify({
      id: `kittmux-${ws.id}-${pane.id}`,
      title: `${pane.name} ${meow(waiting ? 'needs you' : 'has finished')}`,
      body: ws.name,
      rang: what !== 'ready' && this.settings.get(waiting ? 'bellWaiting' : 'bellDone'),
    });
  }

  /** Runs a session's program. */
  start(ws, pane, options = {}) {
    const { w, h } = this.placement.inner(ws, pane.id);
    pane.start({ cols: w, rows: h, colors: this.colors, ...options });
  }

  /** Starts a session in the active workspace, or continues a conversation. `dir` splits the focused pane that way. */
  open(agent, cwd, dir = null, conversation = null) {
    const ws = this.active;
    const { panes } = this.placement.place(ws);
    const spot = dir ? { id: ws.focused, dir } : layout.bestSplit(panes, ws.focused);
    if (ws.tree && (!spot || !layout.canSplit(panes.get(spot.id), spot.dir))) {
      this.hooks.say('No room for another pane. Make the window bigger or close one.');
      return;
    }
    const pane = ws.add({ agent: agent === 'shell' ? null : agent, cwd, conversation }, spot);
    this.#track(ws, pane);
    this.arrange();
    this.start(ws, pane, { resume: conversation !== null });
    this.focus(pane.id);
    this.save();
  }

  /** Closes a session. */
  remove(ws, pane) {
    if (this.closing || ws.panes.get(pane.id) !== pane) return;
    if (ws === this.active) this.hooks.release();
    if (ws === this.active && ws.focused === pane.id) this.hooks.normal();
    ws.remove(pane);
    pane.close();
    this.#updateFocus();
    this.arrange();
    this.save();
  }

  /** Moves to a session of the active workspace. */
  focus(id) {
    this.active.focused = id;
    const { wide } = this.panel;
    this.panel.leave();
    this.#updateFocus();
    if (this.active.zoomed || wide) this.arrange();
    this.hooks.draw();
  }

  /** Tells every pane whether it's the one being looked at. */
  #updateFocus() {
    for (const ws of this.list) {
      for (const pane of ws.panes.values()) pane.focus(ws === this.active && pane.id === ws.focused);
    }
  }

  save() {
    try {
      this.store?.save({ active: this.active.id, panel: this.panel.tab, workspaces: this.list.map((w) => w.saved()) });
    } catch (error) {
      this.hooks.say(`Couldn't save the layout: ${error.message}`);
    }
  }

  /** Shows a session, in whichever workspace it is. */
  goTo(ws, pane) {
    if (!this.list.includes(ws) || ws.panes.get(pane.id) !== pane) return; // It has just closed.
    // Set first: showing the workspace marks its focused session as seen.
    ws.focused = pane.id;
    if (ws !== this.active) this.activate(ws);
    this.focus(pane.id);
  }

  /** Moves to the next session that's waiting, or else to one that's done. */
  goToNext() {
    const all = this.list.flatMap((ws) => ws.order.map((id) => ({ ws, pane: ws.panes.get(id) })));
    const at = all.findIndex(({ pane }) => pane === this.active.pane);
    const next = [...all.slice(at + 1), ...all.slice(0, Math.max(0, at))];
    const found = next.find(({ pane }) => pane.status === 'waiting') ?? next.find(({ pane }) => pane.status === 'done');
    if (!found) {
      this.hooks.say('No other session needs you');
      return;
    }
    this.goTo(found.ws, found.pane);
  }

  /** The session of a tool with a conversation, as { ws, pane }, or null. */
  find(agent, conversation) {
    for (const ws of this.list) {
      for (const pane of ws.panes.values()) if (pane.agent === agent && pane.conversation === conversation) return { ws, pane };
    }
    return null;
  }

  // ---- On screen ----

  /** Gives every pane its size, including those in hidden workspaces. */
  arrange() {
    for (const ws of this.list) {
      for (const pane of ws.panes.values()) {
        const { w, h } = this.placement.inner(ws, pane.id);
        pane.resize(w, h);
      }
    }
    this.hooks.draw();
  }

  /** Tells the panel which session to show. */
  followPanel() {
    const { pane, cwd } = this.active;
    this.panel.follow({ pane: pane ?? null, cwd: pane?.cwd ?? cwd, shared: this.isShared(pane) });
  }

  /** Tells the panel whether it's on screen, and what to show. */
  updatePanel() {
    this.panel.visible = this.placement.panelArea() !== null;
    if (this.panel.visible) this.followPanel();
  }

  /** Saves everything and stops every session. */
  async quit() {
    for (const pane of this.allPanes()) pane.follow();
    this.save();
    this.closing = true;
    await Promise.allSettled(this.allPanes().map((p) => p.close()));
  }
}
