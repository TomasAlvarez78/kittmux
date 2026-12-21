const SQUARES = 5;

/**
 * How full a session's context window is, as five squares and the percent, such as ■■■□□ 62%.
 * Everything comes from the rounded percent, so the same number always looks the same.
 * `level` is the theme's style for it: green, then yellow from 50%, then red above 80%.
 */
export function gauge(percent) {
  const filled = Math.min(SQUARES, Math.round(percent / (100 / SQUARES)));
  const level = percent < 50 ? 'done' : percent <= 80 ? 'working' : 'waiting';
  return { text: `${'■'.repeat(filled)}${'□'.repeat(SQUARES - filled)} ${percent}%`, filled, level };
}

/** Draws the gauge and a space after it, and returns the column after them. With less `room`, draws nothing. */
export function drawGauge(grid, x, y, percent, t, room) {
  const { text, filled, level } = gauge(percent);
  if (room < text.length + 1) return x;
  grid.text(x, y, text.slice(0, filled), t[level]);
  return grid.text(x + filled, y, `${text.slice(filled)} `, t.dim);
}
