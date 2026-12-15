export const SIDEBAR_WIDTH = 25;

/** Status icon, label and colour. Colours are the terminal's own, so they follow its theme. */
export const STATUS = {
  working: { icon: '●', label: 'working', style: '33' },
  waiting: { icon: '▲', label: 'waiting for you', style: '1;31' },
  idle: { icon: '○', label: 'idle', style: '2' },
  done: { icon: '✓', label: 'done', style: '1;32' },
  unknown: { icon: '·', label: 'starting', style: '2' },
  ended: { icon: '×', label: 'ended', style: '31' },
  shell: { icon: '$', label: '', style: '2' },
};

/** Draws the session list in the left columns. `panes` is in display order. */
export function drawSidebar(grid, panes, focusedId, height) {
  const inner = SIDEBAR_WIDTH - 1;
  for (let y = 0; y < height; y++) grid.set(inner, y, '│', '2');
  const waiting = panes.filter((p) => p.status === 'waiting').length;
  grid.text(1, 0, 'kittmux', '1');
  if (waiting) {
    const text = `${waiting} waiting`;
    grid.text(inner - text.length - 1, 0, text, STATUS.waiting.style);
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
    if (on) grid.set(0, y, '▎', '1;34');
    grid.text(1, y, `${first + i + 1}`, on ? '1;34' : '2');
    grid.text(4, y, icon, style);
    grid.text(6, y, pane.name, on ? '1' : '', inner - 6);
    if (y + 1 >= height) return;
    if (on) grid.set(0, y + 1, '▎', '1;34');
    const end = label ? grid.text(6, y + 1, `${label} `, style, inner - 6) : 6;
    if (inner - end > 3) grid.text(end, y + 1, pane.folder, '2', inner - end);
  });
}
