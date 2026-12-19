import { drawCat } from '../cats.js';
import { frame } from '../frame.js';
import { drawHistory, drawSessions, drawWorkspaces } from './lists.js';
import { REMINDER_ROWS, drawReminder } from './reminder.js';
import { drawWaiting } from './waiting.js';

const MIN_WIDTH = 22; // Columns, with the borders. Narrower, the Plain sidebar is easier to read.
const PANEL_KEYS = ['f', 'p', 't', 'fptu'];

const bold = (style) => (style.startsWith('1;') ? style : `1;${style}`);

/**
 * Draws the sidebar of the Fancy style: each part in a box of its own colour. Returns false, having drawn nothing, if
 * the workspaces and sessions don't all fit in boxes, so the Plain sidebar is drawn instead.
 */
export function drawFancySidebar(grid, t, { workspaces, active, inner, height, waiting, reminder, now }) {
  const sessions = active.order.length;
  const top = (workspaces.length + 3) + (sessions * 2 + 3) + 3;
  if (inner < MIN_WIDTH || top > height) return false;
  const c = t.sections;
  const box = (y, h, color, title) => frame(grid, { x: 0, y, w: inner, h }, color, title, bold(color));
  const inside = { left: 1, right: inner - 1, height };

  box(0, workspaces.length + 3, c.workspaces, 'WORKSPACES');
  let y = drawWorkspaces(grid, t, { ...inside, workspaces, active, y: 1, room: workspaces.length, heading: false }) + 1;
  box(y, sessions * 2 + 3, c.sessions, 'SESSIONS');
  y = drawSessions(grid, t, { ...inside, active, y: y + 1, room: () => sessions, heading: false }) + 1;
  box(y, 3, c.history, 'HISTORY');
  drawHistory(grid, t, { ...inside, y: y + 1, text: '↺ Earlier sessions' });
  y += 3;

  // Below, from the bottom up: the keys, then those waiting and those done, each in its box, then the cat.
  let free = height - y;
  let bottom = height;
  const groups = [
    ['WAITING', c.waiting, waiting.filter(({ pane }) => pane.status === 'waiting')],
    ['DONE', c.done, waiting.filter(({ pane }) => pane.status !== 'waiting')],
  ].filter(([, , list]) => list.length);
  const need = (double) => groups.reduce((sum, [, , list]) => sum + list.length * (double ? 2 : 1) + 2, 0);
  if (reminder && free >= REMINDER_ROWS + need(true)) {
    bottom -= REMINDER_ROWS;
    free -= REMINDER_ROWS;
    const key = (k) => (k === '?' ? c.keys : PANEL_KEYS.includes(k) ? c.history : c.sessions);
    drawReminder(grid, t, { y: bottom, width: inner, prefix: reminder, colors: { border: c.keys, title: bold(c.keys), key } });
  }
  if (groups.length && free >= need(false)) {
    const double = free >= need(true);
    let at = bottom - need(double);
    bottom = at;
    free -= need(double);
    for (const [title, color, list] of groups) {
      const rows = list.length * (double ? 2 : 1);
      box(at, rows + 2, color, `${title} ${list.length}`);
      drawWaiting(grid, t, { y: at + 1, rows, width: inner - 2, left: 1, list, now, heading: null });
      at += rows + 2;
    }
  } else if (waiting.length && free >= Math.min(3, waiting.length + 1)) {
    // No room for boxes: the list as in the Plain style.
    const full = waiting.length * 2 + 1;
    const rows = free >= full ? full : Math.min(free, waiting.length + 1);
    bottom -= rows;
    free -= rows;
    drawWaiting(grid, t, { y: bottom, rows, width: inner, list: waiting, now });
  }
  if (free > 3) {
    const pose = waiting.some(({ pane }) => pane.status === 'waiting') ? 'asking' : active.count('working') ? 'sitting' : 'asleep';
    drawCat(grid, t.accent, { x: 1, y: bottom - 3, w: inner - 3, h: 3 }, pose);
  }
  return true;
}
