import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { SHELL, setup, unix } from '../helpers/window.js';

test('everything clickable works', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.click('+ New session');
  await s.sees(/New session ─/);
  await s.click(`${SHELL} Shell`);
  await s.sees(/Shell: where\?/);
  await s.click('Right');
  await s.sees(/which folder/);
  await s.keys('\r');
  await s.sees(/2 Shell/);
  await s.click('1  $ Shell');
  await s.sees(/▎1 {2}\$ Shell/);
  // Clicking in a pane focuses it.
  await s.click([110, 10]);
  await s.sees(/▎2 {2}\$ Shell/);

  await s.click('+ New workspace');
  await s.keys('Two', '\r', '\r');
  await s.sees(/▎Two/);
  await s.click([2, 25]); // Outside the dialog closes it.
  await s.sees(/No sessions/);
  await s.click('Main');
  await s.sees(/▎Main/);

  await s.click('⚙ Settings');
  await s.sees(/Settings ─/);
  await s.click('Show the sidebar');
  await s.sees(/Show the sidebar +‹ Off ›/);
  await s.choose('Theme');
  await s.click('‹ Terminal');
  await s.sees(/Theme +‹ Nord ›/);
  await s.choose('See all keys');
  await s.click('See all keys');
  await s.sees(/Press Ctrl\+B, then/);
  await s.click([5, 5]);
  await s.keys('\x02', 'b');
  await s.sees(/WORKSPACES/);

  await s.click('Two');
  await s.sees(/▎Two/);
  await s.click('Main');
  await s.keys('\x02', 'D');
  await s.sees(/Close Main and its 2 sessions\?/);
  await s.click('No (n)');
  assert.doesNotMatch(s.screen(), /Are you sure/);
  await s.keys('\x02', 'D');
  await s.click('Yes (y)');
  await s.sees(/▎Two/);
  await s.keys('q');
  assert.equal(await s.exited, 0);
});

test('drag to resize, wheel to scroll, select to copy', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('i=1; while [ $i -le 60 ]; do echo "row $i end"; i=$((i+1)); done\r');
  await s.sees(/row 60 end/);
  await s.mouse(64, [60, 10]);
  await s.mouse(64, [60, 10]);
  await s.sees(/↑6 /);
  assert.doesNotMatch(s.screen(), /row 60 end/);

  const [x, y] = s.at('row 50 end');
  await s.drag([x + 4, y], [x + 5, y + 1]);
  assert.equal(s.clipboard, '50 end\nrow 51');
  await s.sees(/Copied/);
  await s.click([x + 5, y]);
  await s.click([x + 5, y]);
  assert.equal(s.clipboard, '50');
  // Typing returns to the newest lines.
  await s.keys('\r');
  await s.sees(/row 60 end/);

  await s.keys('\x02', 'v', SHELL, '\r', '\r');
  await s.sees(/2 Shell/);
  const divider = s.screen().split('\n')[5].lastIndexOf('│') + 1;
  await s.drag([divider, 6], [divider + 15, 6]);
  await sleep(150);
  assert.equal(s.screen().split('\n')[5].lastIndexOf('│') + 1, divider + 15);
  await s.keys('stty size\r');
  await s.sees(/28 32/);
  await s.quits();
});

test('a scrolled-back pane stays put when the scrollback is full', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('seq 1 5200; sleep 2; seq 9001 9010\r');
  await s.sees(/5200/);
  for (let i = 0; i < 5; i++) await s.mouse(64, [60, 10]);
  await s.sees(/↑15 /);
  const top = () => s.screen().split('\n')[1].slice(26).trim();
  const before = top();
  await s.sees(/↑2\d /);
  await sleep(200);
  assert.equal(top(), before);
  await s.quits();
});

test('drags end cleanly when something else happens', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('echo some text here\r');
  await s.sees(/\nsome text|│some text/);
  const start = [30, 3];
  // A dialog opens.
  await s.mouse(0, start);
  await s.keys('\x02', 's');
  await s.sees(/Settings ─/);
  await s.mouse(32, [40, 3]);
  await s.mouse(0, [40, 3], true);
  assert.equal(s.clipboard, undefined);
  await s.keys('\x1b');
  // The window is resized.
  await s.mouse(0, start);
  s.resize(110, 28);
  await sleep(200);
  await s.mouse(32, [40, 3]);
  await s.mouse(0, [40, 3], true);
  assert.equal(s.clipboard, undefined);
  // A divider dragged away and back ends where it started.
  await s.keys('\x02', 'v', SHELL, '\r', '\r');
  await s.sees(/2 Shell/);
  const column = () => s.screen().split('\n')[10].lastIndexOf('│') + 1;
  const at = column();
  await s.mouse(0, [at, 11]);
  await s.mouse(32, [at + 6, 11]);
  await s.mouse(32, [at, 11]);
  await s.mouse(0, [at, 11], true);
  await sleep(100);
  assert.equal(column(), at);
  await s.quits();
});

test('programs that use the mouse receive it, and Alt selects anyway', unix, async () => {
  const { dir, open } = setup();
  const script = path.join(dir, 'mouse.js');
  fs.writeFileSync(script, `process.stdin.setRawMode(true);
    process.stdout.write('\\x1b[?1049h\\x1b[?1002h\\x1b[?1006h\\x1b[Hfull screen text\\r\\n');
    process.stdin.on('data', (d) => {
      if (String(d) === 'n') process.stdout.write('\\x1b[?1002lplain\\r\\n');
      else console.log(JSON.stringify(String(d)).slice(1, -1) + '\\r');
    });`.replaceAll('\\\\', '\\'));
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys(`exec ${process.execPath} ${script}\r`);
  await s.sees(/full screen text/);
  const [x, y] = s.at('full screen text');
  await s.click([x + 4, y + 2]);
  await s.sees(/\[<0;5;3M/);
  await s.sees(/\[<0;5;3m/);
  await s.mouse(64, [x, y]);
  await s.sees(/\[<64;1;1M/);
  await s.drag([x, y], [x + 3, y], 8);
  assert.equal(s.clipboard, 'full');
  assert.doesNotMatch(s.screen(), /\[<8/);
  // Without mouse support, a full-screen program gets arrow keys for the wheel.
  await s.keys('n');
  await s.sees(/plain/);
  await s.mouse(65, [x, y]);
  await s.sees(/u001b\[B/);
  await s.quits();
});
