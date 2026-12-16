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
  grid.text(x, y, `╭${'─'.repeat(w - 2)}╮`, t.accent);
  grid.text(x, y + h - 1, `╰${'─'.repeat(w - 2)}╯`, t.accent);
  for (let r = y + 1; r < y + h - 1; r++) {
    grid.set(x, r, '│', t.accent);
    grid.set(x + w - 1, r, '│', t.accent);
  }
  grid.text(x + 2, y, ` ${title} `, t.strong, w - 4);
  return { x: x + 2, y: y + 1, w: w - 4, h: h - 2 };
}
