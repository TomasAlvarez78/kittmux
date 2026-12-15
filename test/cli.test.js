import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session } from '../src/session.js';

const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'kittmux.js');
const unix = { skip: process.platform === 'win32' && 'uses Unix shells' };

// A failed test must not leave its windows open, or the test run never ends.
const opened = [];
afterEach(() => Promise.all(opened.splice(0).map((s) => s.close())));

function setup() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kittmux-test-')));
  const tools = path.join(dir, 'bin');
  const project = path.join(dir, 'proj');
  fs.mkdirSync(tools);
  fs.mkdirSync(project);
  // Stands in for Claude Code: resuming works only for conversations that were used.
  fs.writeFileSync(path.join(tools, 'claude'), `#!/bin/sh
echo "args: $1 $2"
if [ "$1" = --resume ] && [ ! -f "${dir}/$2" ]; then echo none; exit 1; fi
while read -r line; do
  : > "${dir}/$2"
  printf '\\033[2J\\033[H'
  case "$line" in
    work) printf '\\033]0;\\342\\240\\202 busy\\007' ;;
    ask) printf '\\033]0;x\\007 enter to confirm - esc to cancel\\n' ;;
    idle) printf '\\033]0;\\342\\234\\263 ready\\007' ;;
    later) printf '\\033]0;\\342\\240\\202 busy\\007'; sleep 2; printf '\\033]0;\\342\\234\\263 ready\\007' ;;
    fail) echo broken; exit 9 ;;
  esac
done
`, { mode: 0o755 });
  const env = {
    ...process.env, SHELL: '/bin/sh', ENV: '', PS1: '$ ', PATH: `${tools}:${process.env.PATH}`, KITTMUX_STATE_DIR: path.join(dir, 'state'),
  };
  const open = (...args) => {
    const s = new Session({ file: process.execPath, args: [bin, ...args], cwd: project, cols: 120, rows: 30, env });
    opened.push(s);
    s.saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'state', 'state.json'), 'utf8'));
    s.sees = async (pattern) => {
      for (const end = Date.now() + 15_000; Date.now() < end; await sleep(30)) if (pattern.test(s.screen())) return;
      assert.fail(`Never saw ${pattern} in:\n${s.screen()}`);
    };
    s.keys = async (...keys) => {
      for (const k of keys) {
        s.write(k);
        await sleep(60);
      }
    };
    s.quits = async () => {
      await s.keys('\x02', 'q');
      assert.equal(await Promise.race([s.exited, sleep(8000, 'timeout')]), 0);
    };
    return s;
  };
  return { dir, open };
}

test('split, type, resize, zoom, quit and restore', unix, async () => {
  const { dir, open } = setup();
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('echo left-$((40+2))\r');
  await s.sees(/left-42/);
  await s.keys('\x02', 'v');
  await s.sees(/New session/);
  await s.keys('5', '\r');
  await s.sees(/2 Shell.*\n/);
  await s.keys('stty size\r');
  await s.sees(/28 47/);
  await s.keys('\x02', 'z', 'stty size\r');
  await s.sees(/28 95/);
  await s.keys('\x02', 'z');
  s.resize(140, 40);
  await sleep(300);
  await s.keys('stty size\r');
  await s.sees(/38 57/);
  await s.keys('\x02', 'h', 'echo back-$((1+1))\r');
  await s.sees(/back-2/);
  await s.quits();
  assert.equal(fs.existsSync(path.join(dir, 'state', 'lock')), false);

  s = open();
  await s.sees(/1 Shell.*2 Shell/);
  await s.keys('exit\r');
  await s.sees(/▎1 {2}\$ Shell/);
  await s.keys('exit\r');
  await s.sees(/No sessions/);
  await s.keys('q');
  assert.equal(await s.exited, 0);
});

test('agent status, resume, and falling back to a new conversation', unix, async () => {
  const { open } = setup();
  let s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('work\r');
  await s.sees(/● working/);
  await s.keys('\x02', 'q');
  await s.sees(/still working.*Quit\?/);
  await s.keys('n', 'ask\r');
  await s.sees(/▲ waiting for you/);
  const id = s.saved().workspaces[0].panes[0].conversation;
  await s.keys('\x02', 'v', '5', '\r');
  await s.sees(/2 Shell/);
  // Finishing while another pane is focused shows as done.
  await s.keys('\x02', 'h', 'later\r', '\x02', 'l');
  await s.sees(/● working/);
  await s.sees(/✓ done/);
  await s.keys('\x02', 'o');
  await s.sees(/○ idle/);
  await s.quits();

  s = open();
  await s.sees(new RegExp(`args: --resume ${id.slice(0, 8)}`));
  await s.quits();

  // A conversation that was never used can't be resumed.
  const unused = setup();
  s = unused.open('claude');
  await s.sees(/args: --session-id/);
  const first = s.saved().workspaces[0].panes[0].conversation;
  await s.quits();
  s = unused.open();
  await s.sees(/args: --session-id/);
  await s.sees(/new conversation was started/);
  assert.notEqual(s.saved().workspaces[0].panes[0].conversation, first);
  // A failure later on stays visible and can be restarted.
  await sleep(100);
  await s.keys('fail\r');
  await s.sees(/Claude Code ended with code 9/);
  await s.keys('\r');
  await s.sees(/args: --/);
  await s.quits();
});

test('a second window is refused, or opens unsaved with --fresh', unix, async () => {
  const { open } = setup();
  const first = open('shell');
  await first.sees(/1 Shell/);
  const second = open();
  assert.equal(await second.exited, 1);
  assert.match(second.text(), /already open in another window/);
  const fresh = open('--fresh');
  await fresh.sees(/won't be saved/);
  await fresh.keys('\x1b');
  await sleep(100);
  await fresh.keys('q');
  assert.equal(await fresh.exited, 0);
  assert.equal(first.saved().workspaces[0].panes.length, 1);
  await first.quits();
});

test('workspaces keep their own sessions, which go on running when hidden', unix, async () => {
  const { dir, open } = setup();
  let s = open('claude');
  await s.sees(/args: --session-id/);
  await s.sees(/▎Main/);
  await s.keys('later\r');
  await s.sees(/● working/);

  await s.keys('\x02', 'N');
  await s.sees(/New workspace ─/);
  await s.keys('Client A', '\r');
  await s.sees(/Client A: which folder/);
  await s.keys('\r');
  await s.sees(/New session ─/);
  await s.keys('5', '\r');
  await s.sees(/▎Client A/);
  await s.sees(/1 Shell/);
  assert.doesNotMatch(s.screen(), /Claude Code/);
  // Claude finishes while hidden, and the sidebar says so.
  await s.sees(/Main +1 done/);
  await s.keys('\x02', 'o');
  await s.sees(/▎Main/);
  await s.sees(/1 Claude Code ○ idle/);

  await s.keys('\x02', 'W', '\x15', 'Personal', '\r');
  await s.sees(/▎Personal/);
  await s.keys('\x02', 'w');
  await s.sees(/❯ 1 Personal +1 session/);
  await s.keys('2');
  await s.sees(/▎Client A/);
  await s.quits();
  assert.deepEqual(s.saved().workspaces.map((w) => w.name), ['Personal', 'Client A']);

  // Only the workspace in view starts; the other waits until it's opened.
  s = open();
  await s.sees(/▎Client A/);
  await s.sees(/Personal +not started/);
  await s.keys('\x02', 'w', '1');
  await s.sees(/args: --resume/);
  await s.keys('\x02', 'D');
  await s.sees(/Close Personal and its session\?/);
  await s.keys('y');
  await s.sees(/▎Client A/);
  assert.doesNotMatch(s.screen(), /Personal/);
  await s.keys('\x02', 'D');
  await s.sees(/only workspace/);
  await s.quits();
  assert.deepEqual(s.saved().workspaces.map((w) => w.name), ['Client A']);
  assert.ok(fs.existsSync(path.join(dir, 'state')));
});

test('a layout saved by version 0.2 opens as the Main workspace', unix, async () => {
  const { dir, open } = setup();
  const folder = path.join(dir, 'proj');
  const old = JSON.stringify({
    version: 1,
    layout: { dir: 'row', ratio: 0.5, a: { id: 1 }, b: { id: 2 } },
    panes: [1, 2].map((id) => ({ id, agent: null, cwd: folder, conversation: null })),
    focused: 2, zoomed: false, sidebar: true,
  });
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'state', 'state.json'), old);
  const s = open();
  await s.sees(/▎Main/);
  await s.sees(/1 Shell.*2 Shell/);
  await s.quits();
  assert.equal(fs.readFileSync(path.join(dir, 'state', 'state.v1.json'), 'utf8'), old);
  assert.equal(s.saved().version, 2);
});

test('settings apply at once and survive a restart', unix, async () => {
  const { dir, open } = setup();
  const saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'state', 'settings.json'), 'utf8'));
  const cell = (s, x, y) => s.term.buffer.active.getLine(y).getCell(x);
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 's');
  await s.sees(/Settings/);
  // Down to the theme, then one step to Catppuccin Mocha.
  await s.keys(...Array(7).fill('j'), 'l');
  await s.sees(/❯ Theme +‹ Catppuccin Mocha ›/);
  assert.equal(saved().theme, 'catppuccin-mocha');
  await s.keys('j', 'j', 'l', '\x1b');
  await s.sees(/Ctrl\+A then \?/);
  const checkColours = () => {
    assert.equal(cell(s, 1, 1).getBgColor(), 0x181825); // Sidebar: Mantle
    assert.equal(cell(s, 1, 1).getFgColor(), 0xcdd6f4); // Text
    assert.equal(cell(s, 26, 0).getBgColor(), 0x1e1e2e); // Title row: Base
    assert.equal(cell(s, 26, 0).getFgColor(), 0xcba6f7); // Mauve
  };
  checkColours();
  // The old command key now belongs to the program.
  await s.keys('\x01', 'b');
  await s.sees(/^ 1 Shell/);
  await s.keys('\x01', 'b', '\x01', 'q');
  assert.equal(await s.exited, 0);

  s = open();
  await s.sees(/1 Shell/);
  await sleep(100);
  checkColours();
  await s.keys('\x01', 's', 'k');
  await s.sees(/❯ See all keys/);
  await s.keys('\r');
  await s.sees(/Press Ctrl\+A, then/);
  await s.keys(' ', '\x01', 'q');
  assert.equal(await s.exited, 0);
});

test('closing the window saves the layout and stops the sessions', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('echo pid=$$.\r');
  await s.sees(/pid=\d+\./);
  const pid = Number(/pid=(\d+)\./.exec(s.screen())[1]);
  process.kill(s.pty.pid, 'SIGHUP');
  assert.equal(await Promise.race([s.exited, sleep(8000, 'timeout')]), 0);
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  assert.equal(s.saved().workspaces[0].panes.length, 1);
});

test('rejects unknown commands', async () => {
  const s = new Session({ file: process.execPath, args: [bin, 'nope'] });
  assert.equal(await s.exited, 1);
  assert.match(s.text(), /Unknown command: nope/);
  await s.close();
});
