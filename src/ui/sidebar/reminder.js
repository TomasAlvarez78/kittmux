export const REMINDER_ROWS = 7;

/** The main keys in a box. A narrow sidebar gets one column. */
export function drawReminder(grid, t, { y, width, prefix }) {
  const keys = width >= 28
    ? [['c', 'new', 'o', 'needs you'], ['v', 'split →', '-', 'split ↓'], ['w', 'spaces', 'z', 'zoom'], ['f', 'files', 'p', 'plan'], ['t', 'to-do', '?', 'all keys']]
    : [['c', 'new session'], ['v -', 'split → ↓'], ['o', 'needs you'], ['fptu', 'side panel'], ['?', 'all keys']];
  const line = (row, left, right) => grid.text(0, row, `${left}${'─'.repeat(Math.max(0, width - 2))}${right}`, t.border);
  line(y, '╭', '╮');
  grid.text(2, y, ` ${prefix}, then `, t.dim, width - 4);
  keys.forEach(([key, what, key2, what2], i) => {
    const row = y + 1 + i;
    grid.set(0, row, '│', t.border);
    grid.set(width - 1, row, '│', t.border);
    grid.text(2, row, key, t.accent);
    const at = key2 ? 5 : 7;
    grid.text(at, row, what, t.dim, width - at - 1);
    if (!key2) return;
    grid.text(14, row, key2, t.accent);
    grid.text(17, row, what2, t.dim, width - 18);
  });
  line(y + REMINDER_ROWS - 1, '╰', '╯');
  grid.area(0, y, width, REMINDER_ROWS, { type: 'help' });
}
