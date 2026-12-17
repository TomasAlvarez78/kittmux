import { SETTINGS } from '../system/settings.js';
import * as layout from './layout.js';

const MIN_PANES = 40; // With less room than this beside the panel, the panel covers the panes.

/** Where everything goes in the window: the sidebar, the panes and the panel. The last row is the footer. */
export class Placement {
  #panelWidth = null; // While its edge is being dragged.

  constructor({ settings, stdout, panel }) {
    this.settings = settings;
    this.stdout = stdout;
    this.panel = panel;
  }

  /** The sidebar's width, or 0 if it's hidden or there's no room for it. */
  get sidebarWidth() {
    const width = this.settings.get('sidebarWidth');
    return this.settings.get('sidebar') && this.stdout.columns >= width * 3 ? width : 0;
  }

  /**
   * Where the panel is, or null. With `covers`, it lies over the panes instead of beside them.
   * That only happens while it has the keyboard, so a session being used is never hidden.
   */
  panelArea() {
    if (!this.panel.tab) return null;
    const left = this.sidebarWidth;
    const total = Math.max(1, this.stdout.columns - left);
    const width = this.#panelWidth ?? this.settings.get('panelWidth');
    const covers = this.panel.wide || total - width < MIN_PANES;
    if (covers && !this.panel.focused) return null;
    const w = covers ? total : width;
    return { x: left + total - w, y: 0, w, h: Math.max(1, this.stdout.rows - 1), covers };
  }

  /** Moves the panel's edge to a column, within what's allowed. It's saved when the drag ends. */
  dragPanel(x) {
    const { min, max } = SETTINGS.panelWidth;
    const room = this.stdout.columns - this.sidebarWidth - MIN_PANES;
    this.#panelWidth = Math.max(min, Math.min(max, room, this.stdout.columns - x));
  }

  endPanelDrag() {
    this.settings.set('panelWidth', this.#panelWidth);
    this.#panelWidth = null;
  }

  /** Where the panes are, all together. */
  area() {
    const x = this.sidebarWidth;
    const panel = this.panelArea();
    const taken = panel && !panel.covers ? panel.w : 0;
    return { x, y: 0, w: Math.max(1, this.stdout.columns - x - taken), h: Math.max(1, this.stdout.rows - 1) };
  }

  /** Where each pane of a workspace is, and what's between them (see layout.js). */
  place(ws) {
    return layout.place(ws.tree, this.area());
  }

  /** The part of a pane below its title row. */
  inner(ws, id) {
    const r = ws.zoomed && id === ws.focused ? this.area() : this.place(ws).panes.get(id);
    return { x: r.x, y: r.y + 1, w: Math.max(2, r.w), h: Math.max(1, r.h - 1) };
  }
}
