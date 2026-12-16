import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Grid, diff, fit, textWidth } from '../../src/ui/render.js';

const require = createRequire(import.meta.url);
const { Terminal } = require('@xterm/headless');
const { Unicode11Addon } = require('@xterm/addon-unicode11');

const terminal = (cols, rows) => {
  const t = new Terminal({ cols, rows, allowProposedApi: true });
  t.loadAddon(new Unicode11Addon());
  t.unicode.activeVersion = '11';
  return t;
};
const write = (t, data) => new Promise((resolve) => { t.write(data, resolve); });
const row = (t, y) => t.buffer.active.getLine(y).translateToString(true).trimEnd();
const grid = (cols, rows, ...texts) => {
  const g = new Grid(cols, rows);
  texts.forEach((t, y) => g.text(0, y, t));
  return g;
};

test('measures and shortens text', () => {
  assert.equal(textWidth('a漢✅'), 5);
  assert.equal(textWidth('é'), 1);
  assert.equal(fit('abcdef', 4), 'abc…');
  assert.equal(fit('abcdef', 4, true), '…def');
  assert.equal(fit('漢字漢字', 4), '漢…');
});

test('a frame and its changes draw correctly in a real terminal', async () => {
  const t = terminal(12, 2);
  const a = grid(12, 2, 'ab漢字cd', 'same');
  const b = grid(12, 2, 'abxxx字cd', 'same');
  await write(t, diff(null, a));
  assert.equal(row(t, 0), 'ab漢字cd');
  const change = diff(a, b);
  assert.ok(!change.includes('same'));
  await write(t, change);
  assert.equal(row(t, 0), 'abxxx字cd');
  assert.equal(diff(b, grid(12, 2, 'abxxx字cd', 'same')), '');
});

test('keeps colours and attributes when copying a pane', async () => {
  const source = terminal(10, 1);
  await write(source, '\x1b[1;31mR\x1b[0;38;2;1;2;3;48;5;200mT\x1b[0m漢');
  const g = new Grid(14, 1);
  g.terminal(source, { x: 2, y: 0, w: 10, h: 1 });
  const out = terminal(14, 1);
  await write(out, diff(null, g));
  const cell = (x) => out.buffer.active.getLine(0).getCell(x);
  assert.ok(cell(2).isBold());
  assert.equal(cell(2).getFgColor(), 1);
  assert.equal(cell(3).getFgColor(), 0x010203);
  assert.equal(cell(3).getBgColor(), 200);
  assert.equal(cell(4).getChars(), '漢');
});

test('drawing over half of a wide character blanks the other half', () => {
  const g = grid(6, 1, '漢字');
  g.set(1, 0, '|', '');
  assert.deepEqual(g.chars.slice(0, 4), [' ', '|', '字', '']);
  g.set(2, 0, '|', '');
  assert.deepEqual(g.chars.slice(0, 4), [' ', '|', '|', ' ']);
});
