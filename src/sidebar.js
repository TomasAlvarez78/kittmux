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

/** Draws the session list in the left `width` columns. `panes` is in display order. */
export function drawSidebar(grid, { panes, focusedId, width, height, theme: t }) {
  const inner = width - 1;
  grid.fill(0, 0, inner, height, t.text);
  for (let y = 0; y < height; y++) grid.set(inner, y, '│', t.border);
  const waiting = panes.filter((p) => p.status === 'waiting').length;
  grid.text(1, 0, 'kittmux', t.strong);
  if (waiting) {
    const text = `${waiting} waiting`;
    grid.text(inner - text.length - 1, 0, text, t.waiting);
  }

  // Each session takes two lines and a gap. Scroll so the focused one is visible.
  const room = Math.max(1, Math.floor((height - 1) / 3));
  const focused = panes.findIndex((p) => p.id === focusedId);
  const first = Math.max(0, Math.min(focused - room + 1, panes.length - room));
  panes.slice(first, first + room).forEach((pane, i) => {
    const y = 2 + i * 3;
    const on = pane.id === focusedId;
    const { icon, label, style } = STATUS[pane.status];
    if (y >= height) return;
    if (on) grid.set(0, y, '▎', t.strongAccent);
    grid.text(1, y, `${first + i + 1}`, on ? t.strongAccent : t.dim);
    grid.text(4, y, icon, t[style]);
    grid.text(6, y, pane.name, on ? t.strong : t.text, inner - 6);
    if (y + 1 >= height) return;
    if (on) grid.set(0, y + 1, '▎', t.strongAccent);
    const end = label ? grid.text(6, y + 1, `${label} `, t[style], inner - 6) : 6;
    if (inner - end > 3) grid.text(end, y + 1, pane.folder, t.dim, inner - end);
  });
}
