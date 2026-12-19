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

/** Draws the workspaces, then the sessions of the active one, from the top. */
export function drawLists(grid, t, { workspaces, active, height, inner, line }) {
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
