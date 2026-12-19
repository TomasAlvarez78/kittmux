/** Draws a box with rounded corners in `style`, and a title on its top edge. Its inside is left as it was. */
export function frame(grid, { x, y, w, h }, style, title = '', titleStyle = style) {
  if (w < 2 || h < 2) return;
  grid.text(x, y, `╭${'─'.repeat(w - 2)}╮`, style);
  grid.text(x, y + h - 1, `╰${'─'.repeat(w - 2)}╯`, style);
  for (let r = y + 1; r < y + h - 1; r++) {
    grid.set(x, r, '│', style);
    grid.set(x + w - 1, r, '│', style);
  }
  if (title) grid.text(x + 2, y, ` ${title} `, titleStyle, w - 4);
}
