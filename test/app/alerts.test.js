import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { SHELL, setup, unix } from '../helpers/window.js';

test('alerts make a sound, also from a hidden workspace', unix, async () => {
  const { open } = setup();
  const mac = process.platform === 'darwin';
  const s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('askl\r');
  await s.sees(/● working/);
  await s.keys('\x02', 'N', 'Other', '\r', '\r', SHELL, '\r');
  await s.sees(/Main +1 waiting/);
  await s.hears([1, mac ? 'Ping' : null]);
  await s.keys('\x02', 'o');
  await s.sees(/▎Main/);
  // Finishing is silent until it's switched on, which plays the sound once.
  await s.keys('later\r', '\x02', 'w', '2');
  await s.sees(/Main +1 done/);
  await sleep(300);
  assert.equal(s.heard()[0], 1);
  await s.keys('\x02', 's');
  await s.click('Sound when a session finishes');
  await s.hears([2, mac ? 'Glass' : null]);
  await s.click('Sound when a session needs you');
  await sleep(300);
  assert.equal(s.heard()[0], 2);
  await s.keys('\x1b');
  await s.quits();
});

test('notifications appear only for sessions the user is not looking at', unix, async () => {
  const { open } = setup();
  const s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('ask\r');
  await s.sees(/waiting for you/);
  assert.deepEqual(s.notes, []); // In view.
  await s.keys('\x1b[O', 'later\r'); // The user goes to another app, and it finishes.
  await s.sees(/1 Claude Code ○ idle/);
  assert.deepEqual(s.notes.splice(0), ['i=kittmux-1-1:d=0;Claude Code has finished', 'i=kittmux-1-1:p=body;Main']);
  await s.keys('\x1b[I', 'askl\r', '\x02', 'N', 'O;ther', '\r', '\r', '\x1b');
  await s.sees(/Main +1 waiting/);
  assert.deepEqual(s.notes.splice(0), ['i=kittmux-1-1:d=0;Claude Code needs you', 'i=kittmux-1-1:p=body;Main']);
  await s.quits();
});

test('the waiting list covers every workspace and goes to a session', unix, async () => {
  const { open } = setup();
  let s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('askl\r', '\x02', 'N', 'Other', '\r', '\r', '1', '\r');
  await s.sees(/▎Other/);
  await s.sees(/WAITING *│[^]*▲ Claude Code +now *│[^]*waiting · Main/);
  await s.keys('later\r', '\x02', 'v', SHELL, '\r', '\r');
  await s.sees(/waiting · Main[^]*✓ Claude Code +now *│[^]*done · Other/);
  await s.click('waiting · Main');
  await s.sees(/▎Main/);
  await s.sees(/1 Claude Code ▲ waiting for you/);
  // The finished one wasn't in view, so it's still marked.
  assert.match(s.screen(), /done · Other/);
  await s.click('done · Other');
  await s.sees(/▎Other[^]*▎1 {2}○ Claude Code[^]*idle · Other/);
  // The reminder opens the key list, and both can be switched off.
  await s.sees(/╭─ Ctrl\+B, then ─+╮│/);
  await s.click('Ctrl+B, then');
  await s.sees(/Press Ctrl\+B, then/);
  await s.keys('\x1b');
  await s.sees(/^(?![^]*Press Ctrl\+B, then)/); // The help is closed.
  await s.click('⚙ Settings');
  await s.click('Show the key reminder');
  await s.click('Show the waiting list');
  await s.keys('\x1b');
  await s.sees(/^(?![^]*(?:WAITING|then ─))/); // Both are gone.
  await s.quits();
  s = open();
  await s.sees(/▎Other/);
  await sleep(300);
  assert.doesNotMatch(s.screen(), /WAITING|then ─/);
  await s.quits();
});

test('jumping to a waiting session keeps the done mark of the others', unix, async () => {
  const { open } = setup();
  const s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('\x02', 'v', '1', '\r', '\r');
  await s.sees(/2 Claude Code/);
  await s.keys('askl\r', '\x02', 'h', 'later\r', '\x02', 'N', 'Two', '\r', '\r', '\x1b');
  await s.sees(/▎Two/);
  await s.sees(/Main +1 waiting/);
  await s.sees(/✓ Claude Code/); // The other one finishes too, in the waiting list.
  await s.keys('\x02', 'o');
  await s.sees(/▎2 +▲ Claude Code/);
  await s.sees(/1 +✓ Claude Code/);
  await s.keys('\x02', 'o');
  await s.sees(/▎1 +○ Claude Code/);
  await s.quits();
});
