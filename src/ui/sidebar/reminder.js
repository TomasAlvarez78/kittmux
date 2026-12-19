export const REMINDER_ROWS = 7;

/**
 * The main keys in a box. A narrow sidebar gets one column. `colors` can give the border, the title, and each key
 * its own colour.
 */
export function drawReminder(grid, t, { y, width, prefix, colors = { border: t.border, title: t.dim, key: () => t.accent } }) {
  const keys = width >= 28
    ? [['c', 'new', 'o', 'needs you'], ['v', 'split →', '-', 'split ↓'], ['w', 'spaces', 'z', 'zoom'], ['f', 'files', 'p', 'plan'], ['t', 'to-do', '?', 'all keys']]
    : [['c', 'new session'], ['v -', 'split → ↓'], ['o', 'needs you'], ['fptu', 'side panel'], ['?', 'all keys']];
  const line = (row, left, right) => grid.text(0, row, `${left}${'─'.repeat(Math.max(0, width - 2))}${right}`, colors.border);
  line(y, '╭', '╮');
  grid.text(2, y, ` ${prefix}, then `, colors.title, width - 4);
  keys.forEach(([key, what, key2, what2], i) => {
    const row = y + 1 + i;
    grid.set(0, row, '│', colors.border);
    grid.set(width - 1, row, '│', colors.border);
    grid.text(2, row, key, colors.key(key));
    const at = key2 ? 5 : 7;
    grid.text(at, row, what, t.dim, width - at - 1);
    if (!key2) return;
    grid.text(14, row, key2, colors.key(key2));
    grid.text(17, row, what2, t.dim, width - 18);
  });
  line(y + REMINDER_ROWS - 1, '╰', '╯');
  grid.area(0, y, width, REMINDER_ROWS, { type: 'help' });
}
