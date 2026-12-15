import { textWidth } from './render.js';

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

/** Draws the workspaces, and the sessions of the active one, in the left `width` columns. */
export function drawSidebar(grid, { workspaces, active, width, height, theme: t }) {
  const inner = width - 1;
  grid.fill(0, 0, inner, height, t.text);
  for (let y = 0; y < height; y++) grid.set(inner, y, '│', t.border);
  const line = (y, x, text, style, max = inner - x) => (y < height ? grid.text(x, y, text, style, max) : x);

  // Four rows are headings, buttons and a gap. Sessions get at least half of the rest.
  const wsRoom = Math.max(1, Math.floor((height - 5) / 2));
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
  line(y, 1, '+ New workspace', t.dim);
  grid.area(0, y, inner, 1, { type: 'newWorkspace' });
  y += 2;

  line(y++, 1, 'SESSIONS', t.dim);
  const { order } = active;
  const [first, count] = visible(order.length, order.indexOf(active.focused), Math.floor((height - y - 1) / 2));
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
    line(y, 6, pane.name, on ? t.strong : t.text);
    const end = label ? line(y + 1, 6, `${label} `, t[style]) : 6;
    if (inner - end > 3) line(y + 1, end, pane.folder, t.dim);
    y += 2;
  });
  line(y, 1, '+ New session', t.dim);
  grid.area(0, y, inner, 1, { type: 'newSession' });
}
