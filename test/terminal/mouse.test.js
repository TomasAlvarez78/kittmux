import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { InputParser } from '../../src/terminal/input.js';
import { drag, place } from '../../src/app/layout.js';
import { decodeMouse, encodeMouse } from '../../src/terminal/mouse.js';
import { Grid } from '../../src/ui/render.js';
import { Selection } from '../../src/terminal/selection.js';

const { Terminal } = createRequire(import.meta.url)('@xterm/headless');
const terminal = async (data, options = {}) => {
  const term = new Terminal({ cols: 10, rows: 4, scrollback: 20, allowProposedApi: true, ...options });
  await new Promise((resolve) => { term.write(data, resolve); });
  return term;
};
const write = (term, data) => new Promise((resolve) => { term.write(data, resolve); });

test('reads clicks, drags and the wheel', () => {
  const read = (raw) => {
    const { kind, button, x, y, alt } = decodeMouse(raw);
    return [kind, button, x, y, alt];
  };
  assert.deepEqual(read('\x1b[<0;5;3M'), ['press', 0, 4, 2, false]);
  assert.deepEqual(read('\x1b[<0;5;3m'), ['release', 0, 4, 2, false]);
  assert.deepEqual(read('\x1b[<40;300;3M'), ['drag', 0, 299, 2, true]);
  assert.deepEqual(read('\x1b[<64;1;1M'), ['wheel', 1, 0, 0, false]);
  assert.deepEqual(read('\x1b[<65;1;1M'), ['wheel', -1, 0, 0, false]);
  assert.equal(decodeMouse('\x1b[<66;1;1M'), null);
  const tokens = [];
  new InputParser((t) => tokens.push(t.type)).push('a\x1b[<0;5;3M\x1b[<66;1;1Mb');
  assert.deepEqual(tokens, ['key', 'mouse', 'key']);
});

test('sends programs only the events and format they asked for', () => {
  const press = decodeMouse('\x1b[<0;50;30M');
  const move = decodeMouse('\x1b[<32;50;30M');
  const release = decodeMouse('\x1b[<0;50;30m');
  const sgr = (mode) => [press, move, release].map((e) => encodeMouse(e, 1, 2, { mode, sgr: true }));
  assert.deepEqual(sgr('none'), ['', '', '']);
  assert.deepEqual(sgr('x10'), ['\x1b[<0;2;3M', '', '']);
  assert.deepEqual(sgr('vt200'), ['\x1b[<0;2;3M', '', '\x1b[<0;2;3m']);
  assert.deepEqual(sgr('drag'), ['\x1b[<0;2;3M', '\x1b[<32;2;3M', '\x1b[<0;2;3m']);
  assert.equal(encodeMouse(release, 1, 2, { mode: 'vt200', sgr: false }), '\x1b[M#"#');
  assert.equal(encodeMouse(press, 230, 2, { mode: 'vt200', sgr: false }), '');
});

test('dragging a handle puts it under the pointer', () => {
  const area = { x: 10, y: 0, w: 101, h: 40 };
  const tree = { dir: 'row', ratio: 0.5, a: { id: 1 }, b: { dir: 'col', ratio: 0.5, a: { id: 2 }, b: { id: 3 } } };
  const find = (t, dir) => place(t, area).handles.find((h) => h.dir === dir);
  for (const x of [30, 47, 90]) assert.equal(find(drag(tree, find(tree, 'row'), x, 5), 'row').x, x);
  for (const y of [8, 21, 30]) assert.equal(find(drag(tree, find(tree, 'col'), 70, y), 'col').y, y);
  assert.deepEqual(drag({ id: 1 }, find(tree, 'col'), 70, 8), { id: 1 });
  // The split being dragged was replaced by one in the other direction.
  assert.equal(drag(tree, { ...find(tree, 'col'), path: '' }, 70, 8), tree);
});

test('the topmost clickable area wins', () => {
  const g = new Grid(10, 5);
  g.area(0, 0, 10, 5, 'back');
  g.area(2, 1, 3, 2, 'front');
  assert.deepEqual([g.hit(0, 0), g.hit(2, 1), g.hit(5, 1), g.hit(20, 1)], ['back', 'front', 'back', undefined]);
});

test('selects across lines, joining the wrapped ones', async () => {
  const term = await terminal('one\r\nabcdefghijklmno\r\n漢字 end');
  const text = (a, b) => new Selection(term, { x: a[0], line: a[1] }, { x: b[0], line: b[1] }).text();
  assert.equal(text([1, 0], [1, 2]), 'ne\nabcdefghijkl');
  assert.equal(text([1, 2], [1, 0]), 'ne\nabcdefghijkl'); // Dragged backwards.
  assert.equal(text([0, 3], [2, 3]), '漢字');
  const tester = new Selection(term, { x: 8, line: 1 }, { x: 1, line: 2 }).tester();
  assert.deepEqual([tester(7, 1), tester(8, 1), tester(1, 2), tester(2, 2)], [false, true, true, false]);
});

test('selects whole words', async () => {
  const term = await terminal('a src/x.js 漢字', { cols: 20 });
  const word = (x) => {
    const s = new Selection(term, { x, line: 0 });
    return s.selectWord() && s.text();
  };
  assert.deepEqual([word(5), word(12), word(14), word(1)], ['src/x.js', '漢字', '漢字', false]);
});

test('a selection follows its text as old lines are dropped', async () => {
  const term = await terminal(Array.from({ length: 24 }, (_, i) => `line${i}`).join('\r\n'));
  const s = new Selection(term, { x: 0, line: 10 }, { x: 5, line: 10 });
  const before = s.text();
  await write(term, '\r\nx\r\ny\r\nz');
  assert.equal(s.text(), before);
  await write(term, '\r\nn'.repeat(40));
  assert.equal(s.text(), '');
  await write(term, '\x1b[?1049h');
  assert.equal(s.range(), null);
});
