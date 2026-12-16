import test from 'node:test';
import assert from 'node:assert/strict';
import { bestSplit, leaves, neighbour, place, remove, resize, split } from '../../src/app/layout.js';

const area = { x: 0, y: 0, w: 101, h: 40 };
// 1 on the left; 2 above 3 on the right.
const tree = split(split(split(null, null, null, 1), 1, 'row', 2), 2, 'col', 3);

test('panes fill the area without overlapping', () => {
  const { panes, dividers } = place(tree, area);
  assert.deepEqual(panes.get(1), { x: 0, y: 0, w: 50, h: 40 });
  assert.deepEqual(panes.get(2), { x: 51, y: 0, w: 50, h: 20 });
  assert.deepEqual(panes.get(3), { x: 51, y: 20, w: 50, h: 20 });
  assert.deepEqual(dividers, [{ x: 50, y: 0, h: 40 }]);
});

test('closing a pane gives its space to its neighbour', () => {
  assert.deepEqual(leaves(remove(tree, 1)), [2, 3]);
  assert.deepEqual(place(remove(tree, 2), area).panes.get(3), { x: 51, y: 0, w: 50, h: 40 });
  assert.equal(remove({ id: 1 }, 1), null);
});

test('moves between neighbours', () => {
  const { panes } = place(tree, area);
  assert.equal(neighbour(panes, 2, 'down'), 3);
  assert.equal(neighbour(panes, 3, 'left'), 1);
  assert.equal(neighbour(panes, 1, 'left'), null);
  assert.ok([2, 3].includes(neighbour(panes, 1, 'right')));
});

test('resizing moves the divider on the matching axis, within limits', () => {
  assert.ok(Math.abs(resize(tree, 3, 'right').ratio - 0.55) < 1e-9);
  assert.ok(Math.abs(resize(tree, 3, 'up').b.ratio - 0.45) < 1e-9);
  assert.equal(resize(tree, 1, 'up'), tree);
  let t = tree;
  for (let i = 0; i < 50; i++) t = resize(t, 1, 'left');
  assert.equal(t.ratio, 0.1);
});

test('new panes go where there is room', () => {
  assert.deepEqual(bestSplit(place(tree, area).panes, 1), { id: 1, dir: 'col' });
  assert.equal(bestSplit(place({ id: 1 }, { x: 0, y: 0, w: 30, h: 6 }).panes, 1), null);
});
