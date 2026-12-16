import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { Note } from '../../src/ui/note/index.js';
import { Grid, textWidth } from '../../src/ui/render.js';
import { createTheme } from '../../src/ui/theme.js';
import { tempDir } from '../helpers/temp.js';

const t = createTheme('terminal').main;
const make = (text, name = 'TODO.md') => {
  const dir = tempDir();
  const file = path.join(dir, name);
  if (text !== undefined) fs.writeFileSync(file, text);
  const note = new Note(dir, () => {});
  const keys = (...all) => all.forEach((raw) => note.input({ type: 'key', raw }));
  const paste = (s) => note.input({ type: 'paste', text: s });
  const draw = (w = 30, h = 12) => {
    const grid = new Grid(w, h);
    note.draw(grid, t, { x: 0, y: 0, w, h }, true);
    return { grid, rows: Array.from({ length: h }, (_, y) => grid.chars.slice(y * w, (y + 1) * w).join('')) };
  };
  return { dir, file, note, keys, paste, draw, read: () => fs.readFileSync(file, 'utf8') };
};
const [LEFT, RIGHT, UP, DOWN] = ['\x1b[D', '\x1b[C', '\x1b[A', '\x1b[B'];

test('typing, erasing, moving and undo', () => {
  const { note, keys, paste } = make();
  keys(...'ab', LEFT, 'X', '\r', '\x7f', '\x1b[3~');
  assert.equal(note.text, 'aX');
  paste('1\r\n2\x1b[31m\t3');
  assert.equal(note.text, 'aX1\n2[31m\t3');
  keys('\x1a');
  assert.equal(note.text, 'aX');
  keys('\x19');
  assert.equal(note.text, 'aX1\n2[31m\t3');
  for (let i = 0; i < 20; i++) keys('\x1a');
  assert.equal(note.text, '');
  // Characters made of several parts stay whole.
  paste('é👍🏽x');
  keys(LEFT, '\x7f', '\x7f', '\x7f');
  assert.equal(note.text.endsWith('x'), true);
  assert.equal(/[\ud800-\udbff](?![\udc00-\udfff])/.test(note.text), false);
});

test('lists continue on Enter and end on an empty item', () => {
  const { note, keys } = make();
  keys(...'[] a', '\r', ...'b', '\r', '\r', 'c');
  assert.equal(note.text, '- [ ] a\n- [ ] b\nc');
  const plain = make('* one\n  - two');
  plain.keys(DOWN, '\x1b[F', '\r', 'x');
  assert.equal(plain.note.text, '* one\n  - two\n  - x');
});

test('it only writes when there is something new, and keeps the format of the file', () => {
  const empty = make();
  empty.keys(' ');
  empty.note.save();
  assert.deepEqual(fs.readdirSync(empty.dir), []);
  const { file, note, keys, read } = make('﻿one\r\ntwo\r\n', 'todo.md');
  assert.equal(path.basename(note.file).toLowerCase(), 'todo.md');
  const before = fs.statSync(file).mtimeMs;
  note.save();
  assert.equal(fs.statSync(file).mtimeMs, before);
  keys('X');
  note.save();
  assert.equal(read(), '﻿Xone\r\ntwo\r\n');
  assert.equal(note.state, 'Saved');
});

test('a file changed by someone else is never overwritten without asking', () => {
  let time = 0;
  const change = (c, text) => {
    fs.writeFileSync(c.file, text);
    fs.utimesSync(c.file, ++time, time);
  };
  const a = make('old');
  change(a, 'theirs');
  assert.equal(a.note.refresh(), true);
  assert.equal(a.note.text, 'theirs');

  a.keys('X');
  change(a, 'again!');
  a.note.save();
  assert.equal(a.read(), 'again!');
  assert.match(a.draw(60).rows.join('\n'), /Someone else changed[^]*1 Keep what's here[^]*Xtheirs/);
  a.keys('z'); // Waits for an answer.
  a.keys('2');
  assert.equal(a.note.text, 'again!');

  a.keys('Y');
  change(a, 'third');
  assert.equal(a.note.refresh(), true);
  a.keys('1');
  assert.equal(a.read(), 'aYgain!');

  // Created, or deleted, while typing.
  const b = make();
  b.keys('m');
  change(b, 'made');
  b.note.save();
  assert.deepEqual([b.read(), b.note.conflict], ['made', true]);
  const c = make('x');
  c.keys('y');
  fs.rmSync(c.file);
  c.note.save();
  assert.deepEqual([c.note.conflict, fs.existsSync(c.file)], [true, false]);
  c.keys('1');
  assert.equal(c.read(), 'yx');
});

test('text that cannot be saved is kept elsewhere on closing', () => {
  const state = tempDir();
  const { file, note, keys } = make('x');
  keys('y');
  fs.writeFileSync(file, 'other');
  const rescued = (n) => /It's in (.*)$/.exec(n.finish(state))[1];
  const kept = rescued(note);
  assert.equal(path.dirname(kept), state);
  assert.equal(fs.readFileSync(kept, 'utf8'), 'yx');
  assert.equal(fs.readFileSync(file, 'utf8'), 'other');
  const gone = make();
  gone.keys('z');
  fs.rmSync(gone.dir, { recursive: true });
  gone.note.save();
  assert.match(gone.note.state, /the folder is gone/);
  assert.equal(fs.readFileSync(rescued(gone.note), 'utf8'), 'z');
  // Several at once don't replace each other, and a folder that can't be used isn't the end.
  const many = Array.from({ length: 20 }, (_, i) => {
    const c = make('x');
    c.keys(String(i % 10));
    fs.rmSync(c.dir, { recursive: true });
    return c.note;
  });
  const last = many.pop();
  assert.equal(new Set(many.map(rescued)).size, 19);
  assert.match(last.finish(path.join(file, 'not-a-folder')), /couldn't be saved \(\w+\)\. This is its text:\n9x$/);
  assert.equal(make('x').note.finish(state), null);
});

test('files that are not plain text are left alone', () => {
  for (const data of [Buffer.from([0xff, 0xfe, 65, 0]), Buffer.from([0x61, 0xe9, 0x62]), Buffer.from([1, 0, 2]), Buffer.alloc(300 * 1024, 97)]) {
    const { file, note, keys, draw } = make(data);
    assert.ok(note.error);
    keys('x');
    note.save();
    assert.deepEqual(fs.readFileSync(file), data);
    draw();
  }
});

test('the cursor and clicks land on the right letter at any size', () => {
  const text = '# To do\n- [ ] a long task with several words 漢字漢字 in it\n\n- [x] done\n\tx';
  for (let w = 1; w < 50; w++) {
    const { note, keys, draw } = make(text);
    for (let i = 0; i < text.length + 3; i++) {
      const { grid, rows } = draw(w, 9);
      for (const r of rows) assert.ok(textWidth(r) <= w);
      assert.ok(grid.cursor && grid.cursor.x < w && grid.cursor.y >= 0 && grid.cursor.y < 9, `${w} ${i}`);
      if (w > 3) {
        const { note: row } = grid.hit(0, grid.cursor.y);
        const before = [note.row, note.at];
        note.click(row, grid.cursor.x);
        if (!/\[[ x]\]/.test(note.lines[before[0]].slice(Math.max(0, before[1] - 2), before[1] + 3))) assert.deepEqual([note.row, note.at], before, `${w} ${i}`);
        [note.row, note.at] = before;
      }
      keys(RIGHT);
    }
    for (let i = 0; i < 100; i++) keys(UP);
    assert.equal(note.row, 0);
  }
  const { note } = make(text);
  const grid = new Grid(40, 12);
  note.draw(grid, t, { x: 0, y: 0, w: 40, h: 12 }, true);
  note.click(1, 3);
  assert.match(note.lines[1], /^- \[x\] a long/);
});

test('moving, deleting and selecting by word, line and text', () => {
  const at = (note) => [note.row, note.at];
  const run = (text, ...raws) => {
    const c = make(text);
    c.draw(60);
    c.keys('\x1b[1;5F', ...raws); // From the end.
    return c.note;
  };
  for (const mod of [3, 5]) {
    assert.deepEqual(at(run('one, two-three', `\x1b[1;${mod}D`)), [0, 9]);
    assert.deepEqual(at(run('one, two', `\x1b[1;${mod}D`, `\x1b[1;${mod}D`, `\x1b[1;${mod}C`)), [0, 3]);
    assert.equal(run('one, two', `\x1b[1;${mod}D`, `\x1b[1;${mod}D`, `\x1b[3;${mod}~`).text, ', two');
  }
  assert.equal(run('one two', '\x1b\x7f').text, 'one ');
  assert.equal(run('uno dos árbol 漢字', '\x1b\x7f', '\x1b\x7f').text, 'uno dos ');
  assert.deepEqual(at(run('a\nb', '\x1b[1;3D', '\x1b[1;3D')), [0, 1]); // On to the line before.
  assert.deepEqual(at(run('a\nbcd', '\x1b[1;9D')), [1, 0]);
  assert.equal(run('a\nbcd', '\x15').text, 'a\n');
  for (const top of ['\x1b[1;9A', '\x1b[1;5A', '\x1b[1;5H']) assert.deepEqual(at(run('a\nb\nc', top)), [0, 0]);

  // Selecting.
  const note = run('one\ntwo three', '\x1b[1;4D'); // Shift+Option+Left.
  assert.equal(note.selectedText, 'three');
  assert.equal(run('one\ntwo', '\x1b[1;2A').selectedText, '\ntwo');
  assert.equal(run('one\ntwo', '\x1b[1;2A', 'X').text, 'oneX');
  assert.equal(run('one\ntwo', '\x1b[1;6H', '\x7f').text, '');
  assert.equal(run('one\ntwo', '\x1b[1;6H', '\x7f', '\x1a').text, 'one\ntwo');
  assert.equal(run('one\ntwo', '\x1b[1;2D', '\x1b[1;2D', '\x1b[D', 'X').text, 'one\ntXwo');
  assert.equal(run('one\ntwo', '\x1b[1;2D', '\x1b[1;2D', '\x1b[C').selectedText, '');
  assert.equal(run('a👍🏽b', '\x1b[1;2D', '\x1b[1;2D', '\x18').text.startsWith('a'), true);
  const all = run('one\ntwo');
  all.input({ type: 'key', raw: '', edit: { do: 'all' } });
  assert.equal(all.selectedText, 'one\ntwo');
  all.input({ type: 'paste', text: 'new' });
  assert.equal(all.text, 'new');
  assert.equal(run('- [ ] a', '\x1b[1;4D', '\r').text, '- [ ] \n');

  // Drawn at any size.
  for (let w = 1; w < 30; w++) {
    const c = make('\tuno dos 漢字 tres\n\ncuatro');
    c.draw(w);
    c.keys('\x1b[1;5F', '\x1b[1;6H');
    for (const row of c.draw(w).rows) assert.ok(textWidth(row) <= w);
  }
});

test('tabs count as they are shown, and a click starts another undo step', () => {
  const c = make('\t\tab\nxxxxxx');
  c.draw();
  c.keys('\x1b[F', DOWN, 'Y');
  assert.equal(c.note.lines[1], 'xxxxYxx');
  const tabs = make('a b\t\t\t\tcdef');
  for (let w = 2; w < 14; w++) for (const row of tabs.draw(w).rows) assert.ok(textWidth(row) <= w);
  const two = make('- [ ] a\n- [ ] b');
  two.draw();
  two.note.click(0, 3);
  two.note.click(1, 3);
  two.keys('\x1a');
  assert.equal(two.note.text, '- [x] a\n- [ ] b');
});

test('the first change after the file is loaded again can be undone', () => {
  const c = make('one');
  c.keys('a');
  c.note.save();
  fs.writeFileSync(c.note.file, 'another text');
  c.note.refresh();
  assert.equal(c.note.text, 'another text');
  c.keys('b', '\x1a');
  assert.equal(c.note.text, 'another text');
});
