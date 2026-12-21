import { FANCY_COLOURS, SETTINGS } from '../../system/settings.js';
import { locateTool } from '../../system/tools.js';
import { version } from '../../system/version.js';
import { keyName } from '../../terminal/input.js';
import { fit, textWidth } from '../render.js';
import { bold } from '../theme.js';
import { box } from './box.js';
import { showFile } from './tool-path.js';

/** Where Settings open on the row of the Fancy colours submenu, which is no setting of its own. */
export const COLOURS_ROW = 'fancyColours';

/**
 * Changes settings. `onChange(key)` runs after each change, `onKeys` opens the key list, `onColours` the Fancy colours.
 * With `section`, it is a submenu with only that section's settings, and Esc calls `onBack`.
 */
export class SettingsDialog {
  constructor(settings, { key: start = null, onChange, onKeys, onFile, onColours, section = null, onBack }) {
    this.settings = settings;
    this.onChange = onChange;
    this.onKeys = onKeys;
    this.onFile = onFile;
    this.onColours = onColours;
    this.section = section;
    this.onBack = onBack;
    this.rows = [];
    for (const [key, { section: of, label, command }] of Object.entries(SETTINGS)) {
      if (section ? of !== section : of === FANCY_COLOURS) continue;
      if (!section && this.rows.findLast((r) => r.heading)?.label !== of) this.rows.push({ heading: true, label: of });
      const found = command && locateTool(command);
      this.rows.push({ key, label, value: command && (found ? showFile(found.file) : 'Not found') });
      if (key === 'style') this.rows.push({ label: FANCY_COLOURS, colours: true });
    }
    if (!section) this.rows.push({ label: 'See all keys' });
    const at = this.rows.findIndex((r) => (start === COLOURS_ROW ? r.colours : r.key && r.key === start));
    this.index = Math.max(section ? 0 : 1, at);
  }

  input(token) {
    if (token.type !== 'key') return false;
    const key = keyName(token.raw);
    if (['esc', 'q', 'ctrl+c'].includes(key)) {
      if (!this.onBack || key === 'ctrl+c') return true;
      this.onBack();
      return false;
    }
    if (key === 'up' || key === 'k') this.#move(-1);
    else if (key === 'down' || key === 'j') this.#move(1);
    else if (key === 'left' || key === 'h') this.#change(-1);
    else if (['right', 'l', ' ', 'enter'].includes(key)) this.#change(1);
    return false;
  }

  #move(by) {
    const n = this.rows.length;
    do this.index = (this.index + by + n) % n; while (this.rows[this.index].heading);
  }

  /** Clicking a value changes it: ‹ goes back, anywhere else goes forward. */
  click({ index, by }) {
    this.index = index;
    if (by) this.#change(by);
    return false;
  }

  #change(by) {
    const { key, colours } = this.rows[this.index];
    if (!key) {
      if (by > 0) (colours ? this.onColours : this.onKeys)();
      return;
    }
    if (SETTINGS[key].type === 'file') {
      if (by > 0) this.onFile(key);
      return;
    }
    this.settings.step(key, by);
    this.onChange(key);
  }

  draw(grid, t) {
    const { x, y, w, h } = box(grid, t, this.section ?? 'Settings', 58, this.rows.length + 4);
    const about = ` kittmux ${version} `;
    if (h > 0 && w >= about.length) grid.text(x + w - about.length, y + h, about, t.dim);
    const hint = h >= 4; // A tiny window has room for settings only.
    const room = Math.max(1, hint ? h - 2 : h);
    const first = Math.max(0, Math.min(this.index - room + 1, this.rows.length - room));
    this.rows.slice(first, first + room).forEach((row, i) => {
      const line = y + i;
      if (row.heading) {
        // In the Fancy style, each section has a colour.
        const colors = Object.values(t.sections);
        const color = colors[this.rows.filter((r) => r.heading).indexOf(row) % colors.length];
        grid.text(x, line, row.label, this.settings.get('style') === 'fancy' ? bold(color) : t.strong, w);
        return;
      }
      const index = first + i;
      const on = index === this.index;
      const value = row.value ? `${fit(row.value, Math.max(1, w - textWidth(row.label) - 6), true)} ›`
        : fit(row.key ? `‹ ${this.settings.label(row.key)} ›` : '›', w - 4);
      grid.text(x, line, `${on ? '❯' : ' '} ${row.label}`, on ? t.strongAccent : t.text, w - textWidth(value) - 1);
      const valueAt = x + w - textWidth(value);
      grid.text(valueAt, line, value, on ? t.strongAccent : t.dim);
      // The label works as a switch, but only selects settings with several values.
      const simple = !row.key || ['bool', 'file'].includes(SETTINGS[row.key].type);
      grid.area(x, line, w, 1, { type: 'dialog', value: { index, by: simple ? 1 : 0 } });
      if (!simple) {
        grid.area(valueAt, line, textWidth(value), 1, { type: 'dialog', value: { index, by: 1 } });
        grid.area(valueAt, line, 2, 1, { type: 'dialog', value: { index, by: -1 } });
      }
    });
    if (hint) grid.text(x, y + h - 1, `↑↓ to move · ←→ or click to change · Esc to ${this.onBack ? 'go back' : 'close'}`, t.dim, w);
  }
}
