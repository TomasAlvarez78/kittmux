import { frame } from '../frame.js';

/**
 * Draws a centred box and returns where its content starts. Clicks outside it close the dialog.
 * Clickable parts are { type: 'dialog', value }, and the value goes to the dialog's click().
 */
export function box(grid, t, title, width, height) {
  const w = Math.min(width, grid.cols);
  const h = Math.min(height, grid.rows);
  const x = Math.floor((grid.cols - w) / 2);
  const y = Math.floor((grid.rows - h) / 2);
  grid.fill(x, y, w, h, t.text);
  grid.area(0, 0, grid.cols, grid.rows, { type: 'outside' });
  grid.area(x, y, w, h, { type: 'dialog' });
  frame(grid, { x, y, w, h }, t.accent, title, t.strong);
  return { x: x + 2, y: y + 1, w: w - 4, h: h - 2 };
}
