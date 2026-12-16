import { drawCat, meow } from './cats.js';
import { fit, textWidth } from './render.js';

/** Status icon, label and the name of its style in the theme. */
export const STATUS = {
  working: { icon: '●', label: 'working', style: 'working' },
  waiting: { icon: '▲', label: 'waiting for you', style: 'waiting' },
  idle: { icon: '○', label: 'idle', style: 'dim' },
  done: { icon: '✓', label: 'done', style: 'done' },
  unknown: { icon: '·', label: 'starting', style: 'dim' },
  ended: { icon: '×', label: 'ended', style: 'error' },
  shell: { icon: '$', label: '', style: 'dim' },
};

/** What most needs attention in a workspace, as [text, style]. */
function badge(workspace) {
  const waiting = workspace.count('waiting');
  const done = workspace.count('done');
  if (waiting) return [`${waiting} waiting`, 'waiting'];
  if (done) return [`${done} done`, 'done'];
  if (!workspace.started && workspace.panes.size) return ['not started', 'dim'];
  if (workspace.count('working')) return ['●', 'working'];
  return ['', 'dim'];
}

/** The part of a list that fits, keeping `index` visible: [first, count]. */
function visible(length, index, room) {
  const count = Math.max(0, Math.min(length, room));
  return [Math.max(0, Math.min(index - count + 1, length - count)), count];
}

const WAITING_ORDER = ['waiting', 'done', 'idle'];

/** Sessions that aren't doing anything, in every workspace: those that need the user first, then the longest wait. */
export function waitingSessions(workspaces) {
  return workspaces.flatMap((workspace) => [...workspace.panes.values()].map((pane) => ({ workspace, pane })))
    .filter(({ pane }) => pane.agent && WAITING_ORDER.includes(pane.status))
    .sort((a, b) => WAITING_ORDER.indexOf(a.pane.status) - WAITING_ORDER.indexOf(b.pane.status)
      || a.pane.statusSince - b.pane.statusSince);
}

/** How long ago, in at most three characters or so. */
export function ago(since, now = Date.now()) {
  const minutes = Math.floor((now - since) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  return minutes < 48 * 60 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}

const REMINDER_ROWS = 7;

/** The main keys in a box. A narrow sidebar gets one column. */
function drawReminder(grid, t, { y, width, prefix }) {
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

/** Draws the waiting list in `rows` rows: two per session if they fit, else one, else as many as possible. */
function drawWaiting(grid, t, { y, rows, width, list, now }) {
  grid.text(1, y, 'WAITING', t.dim, width - 1);
  const room = rows - 1;
  const double = room >= list.length * 2;
  const count = double || list.length <= room ? list.length : room - 1;
  list.slice(0, count).forEach(({ workspace, pane }, i) => {
    const row = y + 1 + i * (double ? 2 : 1);
    const { icon, style } = STATUS[pane.status];
    const time = ago(pane.statusSince, now);
    const timeAt = width - time.length - 1;
    // The number tells apart two sessions of the same tool in one workspace.
    const twin = [...workspace.panes.values()].some((p) => p !== pane && p.agent === pane.agent);
    const place = twin ? `${workspace.name} #${workspace.order.indexOf(pane.id) + 1}` : workspace.name;
    grid.text(1, row, icon, t[style]);
    grid.text(3, row, double ? pane.title : `${pane.title} · ${place}`, t.text, timeAt - 4);
    grid.text(timeAt, row, time, t[style]);
    if (double) {
      const at = grid.text(3, row + 1, pane.status, t[style], width - 3);
      grid.text(at, row + 1, ` · ${place}`, t.dim, Math.max(0, width - at));
    }
    grid.area(0, row, width, double ? 2 : 1, { type: 'waiting', workspace, pane });
  });
  if (count < list.length) grid.text(3, y + 1 + count, `${list.length - count} more`, t.dim, width - 3);
}

/**
 * Draws the workspaces, and the sessions of the active one, in the left `width` columns.
 * Below them, if there's room, go the sessions in `waiting` and the keys. `reminder` is the
 * command key's name, or null to leave the keys out.
 */
export function drawSidebar(grid, {
  workspaces, active, width, height, theme: t, waiting = [], reminder = null, now = Date.now(),
}) {
  const inner = width - 1;
  grid.fill(0, 0, inner, height, t.text);
  for (let y = 0; y < height; y++) grid.set(inner, y, '│', t.border);
  const line = (y, x, text, style, max = inner - x) => (y < height ? grid.text(x, y, text, style, max) : x);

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

  // Five rows are headings, buttons and a gap. Sessions get at least half of the rest.
  const wsRoom = Math.max(1, Math.floor((height - 6) / 2));
  const [firstWs, wsCount] = visible(workspaces.length, workspaces.indexOf(active), wsRoom);
  let y = 0;
  line(y++, 1, 'WORKSPACES', t.dim);
  for (const ws of workspaces.slice(firstWs, firstWs + wsCount)) {
    grid.area(0, y, inner, 1, { type: 'workspace', workspace: ws });
    const on = ws === active;
    const [text, style] = badge(ws);
    const textAt = inner - textWidth(text) - 1;
    if (on) line(y, 0, '▎', t.strongAccent);
    line(y, 1, ws.name, on ? t.strong : t.text, Math.max(0, textAt - 2));
    line(y, textAt, text, t[style]);
    y++;
  }
  line(y, 1, meow('+ New workspace'), t.dim);
  grid.area(0, y, inner, 1, { type: 'newWorkspace' });
  y += 2;

  line(y++, 1, 'SESSIONS', t.dim);
  const { order } = active;
  const [first, count] = visible(order.length, order.indexOf(active.focused), Math.max(1, Math.floor((height - y - 2) / 2)));
  order.slice(first, first + count).forEach((id, i) => {
    const pane = active.panes.get(id);
    const on = id === active.focused;
    const { icon, label, style } = STATUS[pane.status];
    grid.area(0, y, inner, 2, { type: 'session', id });
    if (on) {
      line(y, 0, '▎', t.strongAccent);
      line(y + 1, 0, '▎', t.strongAccent);
    }
    line(y, 1, `${first + i + 1}`, on ? t.strongAccent : t.dim);
    line(y, 4, icon, t[style]);
    line(y, 6, fit(pane.title, inner - 6), on ? t.strong : t.text);
    let end = label ? line(y + 1, 6, `${meow(label)} `, t[style]) : 6;
    if (pane.title !== pane.name) end = line(y + 1, end, `${pane.agent?.short ?? pane.name} · `, t.dim);
    if (inner - end > 3) line(y + 1, end, pane.folder, t.dim);
    y += 2;
  });
  line(y, 1, meow('+ New session'), t.dim);
  grid.area(0, y, inner, 1, { type: 'newSession' });
  line(++y, 1, meow('↺ History'), t.dim);
  if (y < height) grid.area(0, y, inner, 1, { type: 'history' });
}
