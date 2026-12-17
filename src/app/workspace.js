import * as layout from './layout.js';
import { Pane } from './pane.js';

/** A named set of panes with its own layout. Its programs keep running while another is shown. */
export class Workspace {
  constructor({ id, name, cwd, layout: tree = null, panes = [], focused = null, zoomed = false }) {
    this.id = id;
    this.name = name;
    this.cwd = cwd;
    this.tree = tree;
    this.panes = new Map(panes.map((p) => [p.id, new Pane(p)]));
    this.focused = this.panes.has(focused) ? focused : this.order[0] ?? null;
    this.zoomed = zoomed;
    this.started = false;
  }

  /** Pane ids in the order they're numbered on screen. */
  get order() {
    return layout.leaves(this.tree);
  }

  get pane() {
    return this.panes.get(this.focused);
  }

  count(status) {
    return [...this.panes.values()].filter((p) => p.status === status).length;
  }

  /** Adds a pane beside another one and returns it. */
  add({ agent, cwd, conversation = null }, spot) {
    const id = Math.max(0, ...this.panes.keys()) + 1;
    const pane = new Pane({ id, agent, cwd, conversation, exact: conversation !== null });
    this.tree = layout.split(this.tree, spot?.id, spot?.dir, id);
    this.panes.set(id, pane);
    return pane;
  }

  /** Removes a pane and, if it had focus, moves focus to the next one. */
  remove(pane) {
    const { order } = this;
    const i = order.indexOf(pane.id);
    this.tree = layout.remove(this.tree, pane.id);
    this.panes.delete(pane.id);
    if (this.focused === pane.id) this.focused = order[i + 1] ?? order[i - 1] ?? null;
  }

  /** Moves the edge of the focused pane one step. */
  resize(direction) {
    this.tree = layout.resize(this.tree, this.focused, direction);
  }

  /** Moves a divider (see layout.js) to a place on screen. */
  drag(divider, x, y) {
    this.tree = layout.drag(this.tree, divider, x, y);
  }

  saved() {
    return {
      id: this.id,
      name: this.name,
      cwd: this.cwd,
      layout: this.tree,
      panes: [...this.panes.values()].map((p) => p.saved()),
      focused: this.focused,
      zoomed: this.zoomed,
    };
  }
}
