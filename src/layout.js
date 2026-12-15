/**
 * Split tree. A leaf is { id }. A split is { dir, ratio, a, b }, where dir 'row' puts
 * a and b side by side and 'col' stacks them. Functions return new trees.
 */
const MIN_COLS = 20;
const MIN_ROWS = 4;

export const leaves = (node) => (!node ? [] : node.dir ? [...leaves(node.a), ...leaves(node.b)] : [node.id]);

export function split(node, id, dir, newId) {
  if (!node) return { id: newId };
  if (node.dir) return { ...node, a: split(node.a, id, dir, newId), b: split(node.b, id, dir, newId) };
  return node.id === id ? { dir, ratio: 0.5, a: node, b: { id: newId } } : node;
}

export function remove(node, id) {
  if (!node || (!node.dir && node.id === id)) return null;
  if (!node.dir) return node;
  const a = remove(node.a, id);
  const b = remove(node.b, id);
  return a && b ? { ...node, a, b } : a ?? b;
}

/** Places every pane. Side-by-side panes get a one-column divider between them. */
export function place(node, area, panes = new Map(), dividers = []) {
  if (!node) return { panes, dividers };
  if (!node.dir) {
    panes.set(node.id, area);
    return { panes, dividers };
  }
  const { x, y, w, h } = area;
  const share = (total) => Math.max(1, Math.min(total - 1, Math.round(total * node.ratio)));
  if (node.dir === 'row') {
    const left = share(w - 1);
    dividers.push({ x: x + left, y, h });
    place(node.a, { x, y, w: left, h }, panes, dividers);
    place(node.b, { x: x + left + 1, y, w: Math.max(1, w - left - 1), h }, panes, dividers);
  } else {
    const top = share(h);
    place(node.a, { x, y, w, h: top }, panes, dividers);
    place(node.b, { x, y: y + top, w, h: Math.max(1, h - top) }, panes, dividers);
  }
  return { panes, dividers };
}

export const canSplit = (rect, dir) => (dir === 'row'
  ? rect.w >= MIN_COLS * 2 + 1 && rect.h >= MIN_ROWS
  : rect.h >= MIN_ROWS * 2 && rect.w >= MIN_COLS);

/** Where a new pane should go: beside the focused pane if it fits, else the largest pane. */
export function bestSplit(panes, focused) {
  const bySize = [...panes.keys()].sort((p, q) => area(panes.get(q)) - area(panes.get(p)));
  for (const id of [focused, ...bySize]) {
    const r = panes.get(id);
    if (!r) continue;
    // Terminal cells are about twice as tall as they are wide.
    const dirs = r.w > r.h * 2.5 ? ['row', 'col'] : ['col', 'row'];
    const dir = dirs.find((d) => canSplit(r, d));
    if (dir) return { id, dir };
  }
  return null;
}
const area = (r) => r.w * r.h;

/** The nearest pane in a direction, or null. */
export function neighbour(panes, id, direction) {
  const from = panes.get(id);
  if (!from) return null;
  const horizontal = direction === 'left' || direction === 'right';
  const [pos, size, cross, crossSize] = horizontal ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w'];
  const forward = direction === 'right' || direction === 'down';
  let best = null;
  for (const [other, r] of panes) {
    if (other === id) continue;
    const gap = forward ? r[pos] - (from[pos] + from[size]) : from[pos] - (r[pos] + r[size]);
    const overlap = Math.min(from[cross] + from[crossSize], r[cross] + r[crossSize]) - Math.max(from[cross], r[cross]);
    if (gap < 0 || overlap <= 0) continue;
    if (!best || gap < best.gap || (gap === best.gap && overlap > best.overlap)) best = { other, gap, overlap };
  }
  return best?.other ?? null;
}

/** Moves the closest divider on the matching axis. */
export function resize(node, id, direction, step = 0.05) {
  const dir = direction === 'left' || direction === 'right' ? 'row' : 'col';
  const delta = direction === 'right' || direction === 'down' ? step : -step;
  const visit = (n) => {
    if (!n?.dir || !leaves(n).includes(id)) return n;
    const side = leaves(n.a).includes(id) ? 'a' : 'b';
    const child = visit(n[side]);
    if (child !== n[side]) return { ...n, [side]: child };
    if (n.dir !== dir) return n;
    return { ...n, ratio: Math.min(0.9, Math.max(0.1, n.ratio + delta)) };
  };
  return visit(node);
}
