import { meow } from '../cats.js';
import { fit, textWidth } from '../render.js';
import { STATUS } from './status.js';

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

/**
 * Writes on one row of the sidebar, between `left` and `right`, and returns the column after it. Rows from `height` down
 * belong to something else. Columns are counted from `left`.
 */
const writer = (grid, { left, right, height }) => (y, x, text, style, max = right - left - x) => (y < height ? grid.text(left + x, y, text, style, max) : left + x) - left;

/** Draws the workspaces from row `y`, at most `room` of them, and "+ New workspace". Returns the row after it. */
export function drawWorkspaces(grid, t, { workspaces, active, y, room, left = 0, right, height, heading = true }) {
  const line = writer(grid, { left, right, height });
  const inner = right - left;
  const [firstWs, wsCount] = visible(workspaces.length, workspaces.indexOf(active), room);
  if (heading) line(y++, 1, 'WORKSPACES', t.dim);
  for (const ws of workspaces.slice(firstWs, firstWs + wsCount)) {
    grid.area(left, y, inner, 1, { type: 'workspace', workspace: ws });
    const on = ws === active;
    const [text, style] = badge(ws);
    const textAt = inner - textWidth(text) - 1;
    if (on) line(y, 0, '▎', t.strongAccent);
    line(y, 1, ws.name, on ? t.strong : t.text, Math.max(0, textAt - 2));
    line(y, textAt, text, t[style]);
    y++;
  }
  line(y, 1, meow('+ New workspace'), t.dim);
  grid.area(left, y, inner, 1, { type: 'newWorkspace' });
  return y + 1;
}

/** Draws the sessions of the active workspace from row `y`, at most `room` of them, and "+ New session". Returns the row after it. */
export function drawSessions(grid, t, { active, y, room, left = 0, right, height, heading = true }) {
  const line = writer(grid, { left, right, height });
  const inner = right - left;
  if (heading) line(y++, 1, 'SESSIONS', t.dim);
  const { order } = active;
  const [first, count] = visible(order.length, order.indexOf(active.focused), room(y));
  order.slice(first, first + count).forEach((id, i) => {
    const pane = active.panes.get(id);
    const on = id === active.focused;
    const { icon, label, style } = STATUS[pane.status];
    grid.area(left, y, inner, 2, { type: 'session', id });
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
  grid.area(left, y, inner, 1, { type: 'newSession' });
  return y + 1;
}

/** "↺ History" on row `y`, which opens earlier conversations. */
export function drawHistory(grid, t, { y, left = 0, right, height, text = '↺ History' }) {
  writer(grid, { left, right, height })(y, 1, meow(text), t.dim);
  if (y < height) grid.area(left, y, right - left, 1, { type: 'history' });
}

/** Draws the workspaces, then the sessions of the active one, from the top, as in the Plain style. */
export function drawLists(grid, t, { workspaces, active, height, inner }) {
  const size = { right: inner, height };
  // Five rows are headings, buttons and a gap. Sessions get at least half of the rest.
  let y = drawWorkspaces(grid, t, { ...size, workspaces, active, y: 0, room: Math.max(1, Math.floor((height - 6) / 2)) });
  y = drawSessions(grid, t, { ...size, active, y: y + 1, room: (at) => Math.max(1, Math.floor((height - at - 2) / 2)) });
  drawHistory(grid, t, { ...size, y });
}
