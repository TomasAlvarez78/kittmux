import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Alerts } from '../src/alert.js';
import { FolderField } from '../src/dialogs.js';
import {
  completeName, listFolder, resolveFolder, showFolder, splitTyped,
} from '../src/files.js';
import { Grid } from '../src/render.js';
import { createTheme } from '../src/theme.js';

const key = (raw) => ({ type: 'key', raw });
const temp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kittmux-test-')));

test('folders are written and split the way people type them', () => {
  const { win32, posix } = path;
  assert.equal(showFolder('/home/me', posix, '/home/me'), '~/');
  assert.equal(showFolder('/home/me/dev', posix, '/home/me'), '~/dev/');
  assert.equal(showFolder('/home/meg', posix, '/home/me'), '/home/meg/');
  assert.equal(showFolder('/', posix, '/home/me'), '/');
  assert.equal(showFolder('C:\\', win32, 'C:\\Users\\me'), 'C:\\');
  assert.equal(showFolder('C:\\Users\\me\\dev', win32, 'C:\\Users\\me'), '~\\dev\\');
  assert.deepEqual(splitTyped('~/de', posix), ['~/', 'de']);
  assert.deepEqual(splitTyped('~', posix), ['~/', '']);
  assert.deepEqual(splitTyped('../..', posix), ['../../', '']);
  assert.deepEqual(splitTyped('.config', posix), ['', '.config']);
  assert.deepEqual(splitTyped('C:\\Us', win32), ['C:\\', 'Us']);
  assert.deepEqual(splitTyped('C:/Users/m', win32), ['C:/Users/', 'm']);
  assert.equal(resolveFolder('C:\\', 'D:\\x', win32), 'C:\\');
});

test('Tab completes as far as it is certain', () => {
  assert.deepEqual(completeName('cl', ['client-a', 'client-b', 'web'], true), { text: 'client-', complete: false });
  assert.deepEqual(completeName('W', ['client-a', 'web'], true), { text: 'web', complete: true });
  assert.deepEqual(completeName('W', ['web'], false), { text: 'W', complete: false });
  assert.deepEqual(completeName('', ['.git', 'src'], true), { text: 'src', complete: true });
});

test('the folder browser always says where it leads', () => {
  const dir = temp();
  for (const n of ['b10', 'b2', 'other', '.hidden']) fs.mkdirSync(path.join(dir, n));
  fs.writeFileSync(path.join(dir, 'file.txt'), '');
  if (process.platform !== 'win32') fs.symlinkSync(path.join(dir, 'other'), path.join(dir, 'link'));
  const f = new FolderField(dir);
  assert.deepEqual([f.folder, f.exists], [dir, true]);
  assert.deepEqual(f.names.filter((n) => n !== 'link'), ['..', 'b2', 'b10', 'other']);
  f.input(key('\x1b[B'));
  assert.equal(f.folder, path.dirname(dir));
  f.input(key('\x1b[B'));
  assert.equal(f.folder, path.join(dir, 'b2'));
  f.input(key('\x1b[A'));
  f.input(key('\x1b[A'));
  assert.equal(f.folder, dir);
  for (const c of 'THE') f.input(key(c));
  assert.deepEqual(f.names, ['other']);
  assert.equal(f.exists, false);
  f.input(key('\x1b[B'));
  f.input(key('\x1b[C'));
  assert.deepEqual([f.folder, f.names], [path.join(dir, 'other'), ['..']]);
  f.input(key('\x1b[D'));
  f.input(key('.'));
  f.input(key('h'));
  assert.deepEqual(f.names, ['.hidden']);
  f.input(key('\x1b[D'));
  assert.equal(f.folder, dir);
  f.input(key('\x15'));
  f.input({ type: 'paste', text: path.parse(dir).root });
  f.input(key('\x1b[D'));
  assert.equal(f.folder, path.parse(dir).root);
  assert.ok(!f.names.includes('..'));
});

test('folders that are missing or unreadable are explained', () => {
  const dir = temp();
  assert.match(listFolder(path.join(dir, 'gone')).error, /doesn't exist/);
  fs.writeFileSync(path.join(dir, 'file'), '');
  assert.match(listFolder(path.join(dir, 'file')).error, /can't be read/);
});

test('the folder browser fits any size and keeps the highlight in view', () => {
  const dir = temp();
  for (let i = 0; i < 30; i++) fs.mkdirSync(path.join(dir, `folder${i}`));
  for (let h = 1; h < 20; h++) {
    const f = new FolderField(dir);
    for (let i = 0; i < 20; i++) f.input(key('\x1b[B'));
    const grid = new Grid(60, h + 2);
    f.draw(grid, createTheme('terminal').dialog, { x: 0, y: 0, w: 60, h }, '');
    const rows = Array.from({ length: h + 2 }, (_, y) => grid.chars.slice(y * 60, (y + 1) * 60).join(''));
    if (h >= 2) assert.match(rows[1], /folder18/);
    if (h >= 6) assert.ok(rows.some((r) => r.startsWith('❯ folder18')), rows.join('\n'));
    assert.equal(rows.slice(h).join('').trim(), '');
  }
});

test('without a sound player, alerts ring the bell', () => {
  const out = [];
  const alerts = new Alerts({ write: (s) => out.push(s) }, { platform: 'win32' });
  alerts.play('waiting');
  assert.deepEqual(out, ['\x07']);
});

test('a sound player that fails falls back to the bell', { skip: process.platform === 'win32' }, async () => {
  const bell = new Promise((resolve) => {
    const alerts = new Alerts({ write: resolve }, { platform: 'linux' });
    alerts.player = '/usr/bin/false';
    alerts.play('done');
  });
  assert.equal(await bell, '\x07');
});
