import { STATUS, ago } from './status.js';

/** Draws the waiting list in `rows` rows: two per session if they fit, else one, else as many as possible. */
export function drawWaiting(grid, t, { y, rows, width, list, now }) {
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
