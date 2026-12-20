import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Alerts } from '../../src/system/alert.js';
import { FolderField } from '../../src/ui/dialogs/index.js';
import {
  completeName, listFolder, readText, resolveFolder, showFolder, splitTyped,
} from '../../src/system/files.js';
import { Grid } from '../../src/ui/render.js';
import { createTheme } from '../../src/ui/theme.js';
import { tempDir } from '../helpers/temp.js';

const key = (raw) => ({ type: 'key', raw });
const temp = () => fs.realpathSync(tempDir());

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

test('odd folders and names do not break the browser', () => {
  const dir = temp();
  for (const n of ['.git', 'App', 'apple']) fs.mkdirSync(path.join(dir, n));
  const f = new FolderField(dir);
  f.input(key('.'));
  assert.deepEqual(f.names, ['.git']);
  f.input(key('\x7f'));
  f.input({ type: 'paste', text: `${'x'.repeat(5000)}/a` }); // Too long for any file system.
  assert.equal(f.exists, false);
  assert.equal(showFolder('/work', path.posix, '/'), '/work/');
  assert.equal(showFolder('/Users/a/work', path.posix, '/Users/a/'), '~/work/');
  assert.equal(completeName('a', ['App', 'apple'], true).text.toLowerCase(), 'app');
  // What can be highlighted is also on screen.
  const gone = new FolderField(path.join(dir, 'gone'));
  gone.input(key('\x1b[B'));
  const grid = new Grid(60, 15);
  gone.draw(grid, createTheme('terminal').dialog, { x: 0, y: 0, w: 60, h: 15 }, '');
  assert.match(grid.chars.join(''), /doesn't exist/);
  assert.match(grid.chars.join(''), /❯ \.\./);
});

test('needing the user replaces the sound for finishing', { skip: process.platform === 'win32' }, async () => {
  const dir = temp();
  const player = path.join(dir, 'player');
  fs.writeFileSync(player, `#!/bin/sh\necho "$1" >> "${dir}/log"\nexec sleep 1\n`, { mode: 0o755 });
  const out = [];
  const alerts = new Alerts({ write: (s) => out.push(s) }, { platform: 'linux' });
  alerts.player = player;
  alerts.play('done');
  const first = alerts.child;
  const log = () => (fs.existsSync(path.join(dir, 'log')) ? fs.readFileSync(path.join(dir, 'log'), 'utf8').match(/aiff/g).length : 0);
  const played = async (n) => { while (log() < n) await new Promise((r) => { setTimeout(r, 20); }); };
  await played(1);
  alerts.play('waiting');
  alerts.play('waiting');
  alerts.play('done');
  await played(2);
  await new Promise((r) => { setTimeout(r, 100); });
  assert.equal(first.signalCode, 'SIGTERM');
  assert.equal(log(), 2);
  assert.deepEqual(out, []);
});

test('notifications use what each terminal has, and ring the bell where it may have nothing', () => {
  const sent = (env, options = {}) => {
    const out = [];
    const alerts = new Alerts({ write: (s) => out.push(s) }, { platform: 'win32', env });
    alerts.notify({ id: 'k-1', title: 'Claude needs you', body: 'a;b\x1b\x07', ...options });
    return out.join('');
  };
  assert.equal(sent({ KITTY_WINDOW_ID: '1' }), '\x1b]99;i=k-1:d=0;Claude needs you\x1b\\\x1b]99;i=k-1:p=body;a b  \x1b\\');
  const common = '\x1b]777;notify;Claude needs you;a b  \x1b\\';
  assert.equal(sent({ TERM_PROGRAM: 'ghostty' }), common);
  assert.equal(sent({ WT_SESSION: 'x' }), `${common}\x07`);
  assert.equal(sent({ WT_SESSION: 'x' }, { rang: true }), common);
  assert.equal(sent({}), '\x07');
  assert.equal(sent({}, { rang: true }), '');
});

test('files over 1 MB, or that are not text, are not shown', () => {
  const dir = temp();
  const write = (name, data) => {
    fs.writeFileSync(path.join(dir, name), data);
    return readText(path.join(dir, name));
  };
  assert.equal(write('fits.txt', 'a'.repeat(1024 * 1024)).text.length, 1024 * 1024);
  assert.match(write('big.txt', 'a'.repeat(1024 * 1024 + 1)).error, /Too big to show \(1\.0 MB; the limit is 1 MB\)/);
  assert.equal(write('image.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0x0d])).error, 'This file isn\'t text');
  assert.equal(write('wide.txt', Buffer.from('\ufeffhi\n', 'utf16le')).text, 'hi\n');
  assert.equal(readText(dir).error, 'This isn\'t a normal file');
});
