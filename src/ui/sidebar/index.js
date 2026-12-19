import { drawCat } from '../cats.js';
import { drawFancySidebar } from './fancy.js';
import { drawLists } from './lists.js';
import { REMINDER_ROWS, drawReminder } from './reminder.js';
import { drawWaiting } from './waiting.js';

export { STATUS, ago, waitingSessions } from './status.js';

/**
 * Draws the workspaces, and the sessions of the active one, in the left `width` columns.
 * Below them, if there's room, go the sessions in `waiting` and the keys. `reminder` is the
 * command key's name, or null to leave the keys out. `fancy` draws each part in a box, if they fit.
 */
export function drawSidebar(grid, {
  workspaces, active, width, height, theme: t, waiting = [], reminder = null, now = Date.now(), fancy = false,
}) {
  const inner = width - 1;
  grid.fill(0, 0, inner, height, t.text);
  for (let y = 0; y < height; y++) grid.set(inner, y, '│', t.border);
  if (fancy && drawFancySidebar(grid, t, { workspaces, active, inner, height, waiting, reminder, now })) return;

  // The bottom blocks only use what the lists above leave free, with a gap between them.
  let free = height - (6 + workspaces.length + active.order.length * 2) - 1;
  let bottom = height;
  const full = waiting.length ? waiting.length * 2 + 1 : 0;
  const gap = full ? 1 : 0; // A line keeps the keys apart from the sessions above.
  if (reminder && free >= REMINDER_ROWS + gap + full) {
    bottom -= REMINDER_ROWS;
    drawReminder(grid, t, { y: bottom, width: inner, prefix: reminder });
    bottom -= gap;
    if (gap) grid.text(1, bottom, '─'.repeat(inner - 2), t.border);
    free -= REMINDER_ROWS + gap;
  }
  if (waiting.length && free >= Math.min(3, waiting.length + 1)) {
    const rows = free >= full ? full : Math.min(free, waiting.length + 1);
    bottom -= rows;
    free -= rows;
    drawWaiting(grid, t, { y: bottom, rows, width: inner, list: waiting, now });
  }

  if (free > 3) {
    const busy = active.count('working') > 0;
    const pose = waiting.some(({ pane }) => pane.status === 'waiting') ? 'asking' : busy ? 'sitting' : 'asleep';
    drawCat(grid, t.accent, { x: 1, y: bottom - 3, w: inner - 3, h: 3 }, pose);
  }

  drawLists(grid, t, { workspaces, active, height, inner });
}
