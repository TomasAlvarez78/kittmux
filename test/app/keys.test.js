import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { setup, unix } from '../helpers/window.js';

test('keys reported the new way work everywhere, and it is switched off on leaving', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  const modes = [];
  for (const prefix of ['>', '<']) {
    s.term.parser.registerCsiHandler({ prefix, final: 'u' }, () => modes.push(`${prefix}${s.term.buffer.active.type}`) > 0);
  }
  await s.sees(/1 Shell/);
  await s.keys(...'echo it-$((1+1))', '\x1b[13;5u');
  await s.sees(/it-2/);
  await s.keys(...'sleep 100', '\r', '\x1b[99;5u', ...'echo it-$((2+1))', '\r');
  await s.sees(/it-3/);
  await s.keys('\x1b[98;5u');
  await s.sees(/split to the right/);
  await s.keys('\x1b[27u');
  await sleep(100);
  assert.doesNotMatch(s.screen(), /split to the right/);
  await s.keys('\x1b[98:66;69u', 'v');
  await s.sees(/New session ─/);
  await s.keys('\x1b[27u');
  await s.quits();
  assert.deepEqual(modes, ['>alternate', '<alternate']); // Each screen has its own setting.
});

test('editing keys work in shells and text boxes, and full-screen programs get them as they are', unix, async () => {
  const { dir, open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys(...'exec bash --norc --noprofile', '\r'); // Some systems' sh can't edit its line.
  await sleep(500);
  // Option+Left, Option+Backspace, Cmd+Left, Cmd+Right and Cmd+Backspace.
  await s.keys(...'one two', '\x1b[1;3D', ...'echo-', '\x1b[127;3u', '\x1b[127;3u', '\x1b[1;9D', ...'echo start-', '\x1b[1;9C', ...'-end', '\r');
  await s.sees(/^.*start-.*two-end *$/m);
  await s.keys(...'nonsense', '\x1b[127;9u', ...'echo clean-$((1+1))', '\r');
  await s.sees(/^.*│clean-2 *$/m);
  const file = path.join(dir, 'raw.mjs');
  fs.writeFileSync(file, `process.stdin.setRawMode(true); process.stdout.write('\\x1b[?1049h\\x1b[Hready');
    process.stdin.on('data', (d) => { process.stdout.write(JSON.stringify(String(d)) + ' '); if (String(d) === 'q') process.exit(); });`);
  await s.keys(...`"${process.execPath}" ${file}`, '\r');
  await s.sees(/ready/);
  await s.keys('\x1b[1;3D', '\x1b[1;2C', '\x1b[127;5u', '\x1b[127;9u');
  await s.sees(/"\\u001b\[1;3D" "\\u001b\[1;2C" "\\b"/);
  await s.keys('q');
  await s.keys('\x02', 'N', ...'my name', '\x1b[1;3D', ...'good ', '\x1b[1;9D', ...'A ', '\x1b[1;9C', ...'!');
  await s.sees(/A my good name!/);
  await s.keys('\x1b');
  await s.quits();
});

test('the command key shows what can follow, and the keys can be clicked', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02');
  await s.sees(/╭─ Ctrl\+B, then ─+╮[^│]*\n[^]*c {4}new session[^]*\? {4}all keys/);
  await s.keys('\x1b');
  await sleep(150);
  assert.doesNotMatch(s.screen(), /split to the right/);
  await s.keys('\x02', 'v');
  await s.sees(/New session ─/);
  assert.doesNotMatch(s.screen(), /split to the right/);
  await s.keys('\x1b');
  await sleep(100);
  await s.keys('\x02');
  await s.sees(/split to the right/);
  await s.click('settings');
  await s.sees(/Show the key reminder/);
  await s.keys('\x1b');
  await sleep(100);
  // A click beside the keys only closes the box.
  await s.keys('\x02');
  await s.sees(/split to the right/);
  await s.click('go to a session');
  await sleep(100);
  assert.doesNotMatch(s.screen(), /split to the right/);
  await s.quits();
});

test('the command key pressed twice reaches the program', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('printf \'go%s\\n\' ne; cat -v\r');
  await s.sees(/gone/); // cat is running, and gets the keys.
  await s.keys('\x02', '\x02', '\r');
  await s.sees(/\^B/);
  assert.doesNotMatch(s.screen(), /split to the right/);
  await s.keys('\x03');
  await s.quits();
});

test('the sidebar hides and comes back, and the pane takes its room', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.sees(/▎1  \$ Shell/);
  await s.keys('\x02', 'b');
  await s.sees(/^(?![^]*(?:SESSIONS|▎1  \$ Shell))/);
  await s.keys('clear; stty size\r');
  await s.sees(/28 120/);
  await s.keys('\x02', 'b');
  await s.sees(/▎1  \$ Shell/);
  await s.keys('clear; stty size\r');
  await s.sees(/28 95/);
  await s.quits();
});
