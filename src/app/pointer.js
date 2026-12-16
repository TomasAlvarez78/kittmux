import { SETTINGS } from '../system/settings.js';
import { encode } from '../terminal/input.js';
import { encodeMouse } from '../terminal/mouse.js';
import { Selection } from '../terminal/selection.js';
import * as layout from './layout.js';
import { MIN_PANES } from './placement.js';

const RESIZE_DELAY = 60; // Programs redraw on every resize, so don't pass on each step of a drag.
const DOUBLE_CLICK = 400;

/**
 * The mouse: what a click does, dragging, selecting text, and passing events on to programs.
 * `actions` are the ones of commands that a click can also start: newWorkspace, pick, openHistory,
 * openSettings, openHelp, askRestart and command(raw).
 */
export class Pointer {
  #drag = null; // What the mouse button is holding: a divider, a selection or a program.
  #lastClick = { time: 0 };
  #resizeTimer = null;

  constructor({ stdout, settings, placement, renderer, workspaces, panel, view, actions }) {
    this.stdout = stdout;
    this.settings = settings;
    this.placement = placement;
    this.renderer = renderer;
    this.workspaces = workspaces;
    this.panel = panel;
    this.view = view;
    this.actions = actions;
  }

  /** Takes a mouse event (see input.js). */
  input(event) {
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
    if (this.view.dialog) this.#mouseInDialog(event, target);
    else if (target.type === 'pane') this.#mouseInPane(event, target);
    else if (target.type === 'panel') {
      if (kind === 'press') this.view.mode = 'normal';
      const { tab } = this.panel;
      this.#drag = this.panel.mouse(event, target);
      if (this.panel.tab === tab) return;
      this.workspaces.arrange();
      this.workspaces.save();
    } else if (target.type === 'panelEdge' && kind === 'press' && button === 0) this.#dragPanel(event);
    else if (kind === 'press' && button === 0) this.#click(event, target);
  }

  /** Lets go of whatever is being dragged, because the screen is about to change. */
  release() {
    const drag = this.#drag;
    this.#drag = null;
    this.#lastClick = { time: 0 };
    drag?.cancel?.();
  }

  #mouseInDialog({ kind, button }, target) {
    const dialog = this.view.dialog;
    let close = false;
    if (kind === 'wheel') dialog.input({ type: 'key', raw: button > 0 ? '\x1b[A' : '\x1b[B' });
    else if (kind !== 'press' || button !== 0) return;
    else if (target.type === 'outside') close = true;
    else if (target.value !== undefined) close = dialog.click(target.value);
    if (close && this.view.dialog === dialog) this.view.dialog = null;
  }

  #click({ x, y }, { type, workspace, pane, id, handle, raw }) {
    const ws = this.workspaces.active;
    this.view.mode = 'normal';
    if (type === 'workspace') {
      if (workspace !== ws) this.workspaces.activate(workspace);
    } else if (type === 'newWorkspace') this.actions.newWorkspace();
    else if (type === 'waiting') this.workspaces.goTo(workspace, pane);
    else if (type === 'session') this.workspaces.focus(id);
    else if (type === 'newSession') this.actions.pick();
    else if (type === 'history') this.actions.openHistory();
    else if (type === 'settings') this.actions.openSettings();
    else if (type === 'restart') this.actions.askRestart();
    else if (type === 'help') this.actions.openHelp();
    else if (type === 'key' && raw) this.actions.command(raw);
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
      this.view.mode = 'normal';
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
      if (this.settings.get('copyOnSelect')) this.renderer.copy(pane.selection.text());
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
        if (pane.selection && this.settings.get('copyOnSelect')) this.renderer.copy(pane.selection.text());
      },
    };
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

  close() {
    clearTimeout(this.#resizeTimer);
  }
}
