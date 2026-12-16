import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session } from '../src/terminal/session.js';
import { tempDir } from './temp.js';

const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'kittmux.js');
const unix = { skip: process.platform === 'win32' && 'uses Unix shells' };

// A failed test must not leave its windows open, or the test run never ends.
const opened = [];
afterEach(() => Promise.all(opened.splice(0).map((s) => s.close())));

function setup(program = bin) {
  const dir = fs.realpathSync(tempDir());
  const tools = path.join(dir, 'bin');
  const project = path.join(dir, 'proj');
  fs.mkdirSync(tools);
  fs.mkdirSync(project);
  // Stands in for Claude Code: resuming works only for conversations that were used.
  fs.writeFileSync(path.join(tools, 'claude'), `#!/bin/sh
[ "$1" = --safe-mode ] && cat "${dir}/claude-usage" && exit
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
    askl) printf '\\033]0;\\342\\240\\202 busy\\007'; sleep 2; printf '\\033]0;x\\007 enter to confirm - esc to cancel\\n' ;;
    fail) echo broken; exit 9 ;;
    switch*) mkdir -p "$HOME/.claude/sessions"; : > "${dir}/\${line#* }"
      echo "{\\"pid\\":$$,\\"sessionId\\":\\"\${line#* }\\",\\"startedAt\\":$(date +%s)000}" > "$HOME/.claude/sessions/$$.json"; echo switched ;;
  esac
done
`, { mode: 0o755 });
  fs.writeFileSync(path.join(tools, 'agy'), `#!/bin/sh
echo run >> "${dir}/agy-runs"
[ -f "${dir}/agy-usage" ] && cat "${dir}/agy-usage"
`, { mode: 0o755 });
  // Stands in for macOS's sound player and notes what it was asked to play.
  const sounds = path.join(dir, 'sounds');
  fs.writeFileSync(path.join(tools, 'afplay'), `#!/bin/sh\necho "$1" >> "${sounds}"\n`, { mode: 0o755 });
  const env = {
    ...process.env, SHELL: '/bin/sh', ENV: '', PS1: '$ ', PATH: `${tools}:${process.env.PATH}`, HOME: dir, KITTY_WINDOW_ID: '1', SHELL_SESSIONS_DISABLE: '1', CLAUDE_CONFIG_DIR: '', COPILOT_HOME: '', KITTMUX_STATE_DIR: path.join(dir, 'state'),
  };
  const open = (...args) => {
    const s = new Session({ file: process.execPath, args: [program, ...args], cwd: project, cols: 120, rows: 30, env });
    opened.push(s);
    let bells = 0;
    s.term.onBell(() => { bells++; });
    s.notes = [];
    s.term.parser.registerOscHandler(99, (data) => s.notes.push(data) > 0);
    // How many alerts were heard, and on macOS, the last one.
    s.heard = () => {
      if (process.platform !== 'darwin') return [bells, null];
      const played = fs.existsSync(sounds) ? fs.readFileSync(sounds, 'utf8').trim().split('\n') : [];
      return [played.length, path.basename(played.at(-1) ?? '', '.aiff') || null];
    };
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
    // Finds text on screen and returns the mouse position of its first character.
    s.at = (text) => {
      const lines = s.screen().split('\n');
      const y = lines.findIndex((l) => l.includes(text));
      assert.ok(y >= 0, `No "${text}" in:\n${s.screen()}`);
      return [lines[y].indexOf(text) + 1, y + 1];
    };
    // Moves down a list until a row is the chosen one.
    s.choose = async (label) => {
      for (let i = 0; i < 40 && !s.screen().includes(`❯ ${label}`); i++) await s.keys('j');
      assert.ok(s.screen().includes(`❯ ${label}`), `${label} isn't in the list`);
    };
    s.mouse = (code, [x, y], up = false) => s.keys(`\x1b[<${code};${x};${y}${up ? 'm' : 'M'}`);
    s.click = async (where) => {
      const at = typeof where === 'string' ? s.at(where) : where;
      await s.mouse(0, at);
      await s.mouse(0, at, true);
    };
    s.drag = async (from, to, mods = 0) => {
      await s.mouse(mods, from);
      await s.mouse(32 + mods, to);
      await s.mouse(mods, to, true);
    };
    s.on('clipboard', (data) => { s.clipboard = Buffer.from(data.split(';')[1], 'base64').toString(); });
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
  await s.keys('5', '\r', '\r');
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
  await s.keys('false\r', 'exit\r');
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
  await s.keys('\x02', 'v', '5', '\r', '\r');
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

test('alerts make a sound, also from a hidden workspace', unix, async () => {
  const { open } = setup();
  const mac = process.platform === 'darwin';
  const s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('askl\r');
  await s.sees(/● working/);
  await s.keys('\x02', 'N', 'Other', '\r', '\r', '5', '\r');
  await s.sees(/Main +1 waiting/);
  await sleep(300);
  assert.deepEqual(s.heard(), [1, mac ? 'Ping' : null]);
  await s.keys('\x02', 'o');
  await s.sees(/▎Main/);
  // Finishing is silent until it's switched on, which plays the sound once.
  await s.keys('later\r', '\x02', 'w', '2');
  await s.sees(/Main +1 done/);
  await sleep(300);
  assert.equal(s.heard()[0], 1);
  await s.keys('\x02', 's');
  await s.click('Sound when a session finishes');
  await sleep(300);
  assert.deepEqual(s.heard(), [2, mac ? 'Glass' : null]);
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

test('sessions start in the folder chosen in the browser', unix, async () => {
  const { dir, open } = setup();
  fs.mkdirSync(path.join(dir, 'proj', 'client a', 'café'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'proj', 'website'));
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 'c', '5', '\r');
  await s.sees(/which folder/);
  await s.sees(/Opens in \S*\/proj *│/);
  await s.click('client a/');
  await s.sees(/Opens in \S*\/proj\/client a *│/);
  await s.keys('\x1b[B', '\x1b[B');
  await s.sees(/❯ café\//);
  await s.sees(/Opens in \S*\/client a\/café/);
  await s.keys('\r');
  await s.sees(/2 Shell/);
  assert.equal(s.saved().workspaces[0].panes[1].cwd, path.join(dir, 'proj', 'client a', 'café'));
  await s.keys('\x02', 'c', '5', '\r', '\x1b[D', '\x1b[D', 'web');
  await s.sees(/ website\//);
  await s.sees(/No folder at \S*\/web *│/);
  await s.keys('\r');
  await s.sees(/That folder doesn't exist/);
  await s.keys('\t', '\r');
  await s.sees(/3 Shell/);
  assert.equal(s.saved().workspaces[0].panes[2].cwd, path.join(dir, 'proj', 'website'));
  await s.quits();
});

test('the files panel shows folders and files beside the session', unix, async () => {
  const { dir, open } = setup();
  const proj = path.join(dir, 'proj');
  fs.mkdirSync(path.join(proj, 'docs'));
  fs.mkdirSync(path.join(proj, '.git'));
  fs.writeFileSync(path.join(proj, '.env'), 'x');
  fs.writeFileSync(path.join(proj, 'docs', 'setup.md'), '# Set up\n\nRun **this** now\n');
  fs.writeFileSync(path.join(proj, 'code.js'), 'first();\nsecond();\n');
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 'f');
  await s.sees(/Files.*×/);
  await s.sees(/▸ docs\/[^]*code\.js/);
  assert.doesNotMatch(s.screen(), /\.env|\.git/);
  await s.keys('.');
  await s.sees(/\.env/);
  assert.doesNotMatch(s.screen(), /\.git/);
  await s.keys('g', '\r');
  await s.sees(/▾ docs\/[^]*setup\.md/);
  await s.click('setup.md');
  await s.sees(/‹ docs\/setup\.md[^]*Set up[^]*Run this now/);
  // The session gets the keyboard back, with the panel still open and the pane narrower.
  await s.keys('\x1b');
  await sleep(100);
  await s.keys('stty size\r');
  await s.sees(/28 49/);
  // Changes on disk appear by themselves.
  fs.writeFileSync(path.join(proj, 'docs', 'setup.md'), '# Changed\n');
  await s.sees(/Changed/);
  const [x, y] = s.at('Changed');
  await s.drag([x, y], [x + 3, y]);
  assert.equal(s.clipboard, 'Chan');
  await s.click('‹ docs');
  await s.click('code.js');
  await s.sees(/1 {2}first\(\);/);
  const from = s.at('first();');
  await s.drag([from[0] - 3, from[1]], [from[0] + 20, from[1] + 1]);
  assert.equal(s.clipboard, 'first();\nsecond();');
  // Dragging the edge resizes the panel.
  await s.drag([75, 10], [65, 10]);
  await s.keys('\x1b');
  await sleep(150);
  await s.keys('clear; stty size\r');
  await s.sees(/28 40/);
  // Too narrow for both: the panel covers the session, and Esc removes it.
  s.resize(80, 24);
  // Shrinking the window never puts it in front of the session being used.
  await s.sees(/1 Shell/);
  await sleep(200);
  assert.doesNotMatch(s.screen(), /code\.js/);
  await s.keys('\x02', 'f');
  await s.sees(/‹ code\.js/);
  assert.doesNotMatch(s.screen(), /1 Shell/);
  await s.keys('\x1b');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 'f');
  await s.sees(/‹ code\.js/);
  await s.click('1  $ Shell');
  await s.sees(/1 Shell/);
  await s.keys('clear; stty size\r');
  await s.sees(/22 80|22 55/);
  // With room for both it's beside the session again. Widened, it gives way when a session is chosen.
  s.resize(120, 30);
  await s.sees(/1 Shell.*Files/);
  await s.keys('\x02', 'l', '\x02', 'z');
  await sleep(100);
  assert.doesNotMatch(s.screen(), /1 Shell/);
  await s.keys('\x02', '1');
  await s.sees(/1 Shell.*Files/);
  await s.quits();
  s = open();
  await s.sees(/Files.*×/);
  await s.click('×');
  await sleep(100);
  assert.doesNotMatch(s.screen(), /Files/);
  await s.quits();
  assert.equal(s.saved().panel, null);
});

test('the plan panel follows the session and its changes', unix, async () => {
  const { dir, open } = setup();
  const s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('\x02', 'p');
  await s.sees(/No plan in this session yet/);
  const id = s.saved().workspaces[0].panes[0].conversation;
  const plans = path.join(dir, '.claude', 'plans');
  fs.mkdirSync(plans, { recursive: true });
  fs.writeFileSync(path.join(plans, 'other-of-00000000-0000-4000-8000-000000000000.md'), '# Not mine');
  fs.writeFileSync(path.join(plans, `nice-name-of-${id}.md`), '# Build it\n\n1. First step');
  await s.sees(/Claude Code[^]*Changed[^]*Build it[^]*1\. First step/);
  fs.writeFileSync(path.join(plans, `nice-name-of-${id}.md`), '# Build it\n\n1. Better step');
  await s.sees(/Better step/);
  // A second one is newer, so it's shown; the first is a click away.
  await sleep(20);
  fs.writeFileSync(path.join(plans, `nice-name-of-${id}-agent-1.md`), '# Second');
  await s.sees(/‹ 1 of 2 ›[^]*Second/);
  await s.click('of 2');
  await s.sees(/‹ 2 of 2 ›[^]*Better step/);
  // Another session doesn't show this one's plan.
  await s.keys('\x1b');
  await sleep(100);
  await s.keys('\x02', '-', '5', '\r', '\r');
  await s.sees(/This isn't an AI session/);
  await s.click('1  ');
  await s.sees(/Better step/);
  await s.quits();
});

test('after changing conversation inside Claude, its plan and a restart follow', unix, async () => {
  const { dir, open } = setup();
  const other = '12345678-aaaa-bbbb-cccc-1234567890ab';
  const plans = path.join(dir, '.claude', 'plans');
  fs.mkdirSync(plans, { recursive: true });
  fs.writeFileSync(path.join(plans, `x-of-${other}.md`), '# The other plan\n');
  let s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('\x02', 'p');
  await s.sees(/No plan in this session/);
  await s.keys('\x1b', `switch ${other}\r`);
  await s.sees(/switched[^]*The other plan|The other plan[^]*switched/);
  assert.equal(s.saved().workspaces[0].panes[0].conversation, other);
  await s.quits();
  s = open();
  await s.sees(new RegExp(`args: --resume ${other.slice(0, 8)}`));
  await s.quits();
});

test('an earlier conversation is resumed from the history, and stays after a restart', unix, async () => {
  const { dir, open } = setup();
  const ids = ['11111111-aaaa-bbbb-cccc-1234567890ab', '22222222-aaaa-bbbb-cccc-1234567890ab'];
  const other = path.join(dir, 'other');
  fs.mkdirSync(other);
  const logs = path.join(dir, '.claude', 'projects', other.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(path.join(logs, `${ids[0]}.jsonl`), `${JSON.stringify({ type: 'user', cwd: other, message: { content: 'hi' } })}\n${JSON.stringify({ type: 'ai-title', aiTitle: 'Fix the login' })}\n`);
  const agy = path.join(dir, '.gemini', 'antigravity-cli');
  fs.mkdirSync(path.join(agy, 'conversations'), { recursive: true });
  fs.writeFileSync(path.join(agy, 'conversations', `${ids[1]}.db`), '');
  fs.writeFileSync(path.join(agy, 'history.jsonl'), `${JSON.stringify({ conversationId: ids[1], display: 'Look at the parser', timestamp: Date.now() + 5000, workspace: other })}\n`);
  fs.writeFileSync(path.join(dir, ids[0]), ''); // Lets the stand-in resume it.
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.click('↺ History');
  await s.sees(/Recent conversations[^]*Antigravity +Look at the parser +other +now[^]*Claude Code +Fix the login/);
  await s.keys('\t');
  await s.sees(/Nothing matches/);
  await s.keys('\t', 'login');
  await s.sees(/❯ Claude Code +Fix the login/);
  await s.keys('\r');
  await s.sees(/Claude Code: where\?/);
  await s.keys('\r');
  await s.sees(/2 Claude Code[^]*args: --resume 11111111/);
  const saved = () => s.saved().workspaces[0].panes.map((p) => [p.conversation, p.cwd, p.exact]);
  assert.deepEqual(saved()[1], [ids[0], other, true]);
  // Choosing it again goes to it.
  await s.keys('\x02', '1', '\x02', 'H', 'login', '\r');
  await s.sees(/▎2 +[^ ] Claude Code/);
  assert.equal(saved().length, 2);
  await s.quits();
  s = open();
  await s.sees(/args: --resume 11111111/);
  await s.quits();
});

test('the to-do saves itself in the folder of the session', unix, async () => {
  const { dir, open } = setup();
  const file = path.join(dir, 'proj', 'TODO.md');
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 't');
  await s.sees(/TODO\.md · New/);
  await s.keys(...'[] buy milk', '\r', ...'tea');
  await s.sees(/- \[ \] buy milk *\n[^]*- \[ \] tea/);
  await s.sees(/TODO\.md · Saved/);
  assert.equal(fs.readFileSync(file, 'utf8'), '- [ ] buy milk\n- [ ] tea');
  const [x, y] = s.at('[ ] buy');
  await s.click([x + 1, y]);
  await s.sees(/- \[x\] buy milk/);
  // Someone else changes the file.
  await s.sees(/Saved/);
  fs.writeFileSync(file, 'theirs\n');
  await s.sees(/theirs/);
  await s.keys('\x1b[200~and mine\x1b[201~', '\x1b');
  await sleep(100);
  assert.equal(fs.readFileSync(file, 'utf8'), 'theirs\nand mine');
  // Keys go to the session again.
  await s.keys('echo it-$((1+1))\r');
  await s.sees(/it-2/);
  // It's under the files, and each gets its own keys.
  await s.sees(/Files +Plan +Prompts +Usage[^]*── TODO\.md · Saved ─+ × ─/);
  await s.click('Files');
  await s.keys('j', '\x02', 'j', 'Z', '\t', 'k', '\x1b');
  await sleep(100);
  assert.equal(fs.readFileSync(file, 'utf8'), 'theirs\nand mineZ');
  // Its line can be dragged, and the cross hides it.
  const line = s.at('── TODO.md');
  await s.drag(line, [line[0], line[1] - 4]);
  await sleep(100);
  assert.equal(s.at('── TODO.md')[1], line[1] - 4);
  const bar = s.at('── TODO.md');
  const cross = s.screen().split('\n')[bar[1] - 1].lastIndexOf('×');
  await s.click([cross + 1, bar[1]]);
  await sleep(100);
  assert.doesNotMatch(s.screen(), /TODO\.md ·/);
  await s.keys('\x02', 't');
  await s.sees(/TODO\.md ·/);
  await s.keys('\x02', 't');
  await sleep(100);
  assert.doesNotMatch(s.screen(), /TODO\.md ·/);
  await s.keys('echo it-$((2+1))\r');
  await s.sees(/it-3/);
  await s.quits();
});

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

test('sessions are named by what they are about, unless the user names them', unix, async () => {
  const { dir, open } = setup();
  const proj = fs.realpathSync(path.join(dir, 'proj'));
  let s = open('claude');
  await s.sees(/args: --session-id/);
  const { conversation } = s.saved().workspaces[0].panes[0];
  const logs = path.join(dir, '.claude', 'projects', proj.replace(/[^a-zA-Z0-9]/g, '-'));
  const log = path.join(logs, `${conversation}.jsonl`);
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(log, `${JSON.stringify({ type: 'user', cwd: proj, message: { content: 'can you look at the parser of config.yaml please' } })}\n`);
  await s.sees(/│ 1 Claude Code · Parser config\.yaml ○ idle[^]*▎1 +○ Parser config\.yaml[^]*idle Claude · proj/);
  fs.appendFileSync(log, `${JSON.stringify({ type: 'ai-title', aiTitle: 'Fix the parser' })}\n`);
  await s.sees(/Claude Code · Fix the parser/);
  fs.appendFileSync(log, `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'It is **fine**.' }] } })}\n`);
  await s.keys('\x02', 'm', '\r');
  await s.sees(/Files +Plan +Prompts +Usage[^]*‹ 1 of 1[^]*can you look at the[^]*It is fine\./);
  await s.keys('\x02', 'm');
  await s.keys('\x02', 'n', ...'mine', '\r');
  await s.sees(/▎1 +○ mine/);
  await s.quits();
  const state = fs.readFileSync(path.join(dir, 'state', 'state.json'), 'utf8');
  assert.match(state, /"label": ?"mine"/);
  assert.doesNotMatch(state, /arser/);
  fs.writeFileSync(path.join(dir, conversation), '');
  s = open();
  await s.sees(/Claude Code · mine/);
  await s.keys('\x02', 'n', '\x15', '\r');
  await s.sees(/Claude Code · Fix the parser/);
  await s.click('⚙ Settings');
  await s.click('Name sessions by topic');
  await s.keys('\x1b');
  await s.sees(/▎1 +○ Claude Code/);
  await s.quits();
});

test('it offers to restart when its code changes, and only if the new code works', unix, async () => {
  const root = path.join(path.dirname(bin), '..');
  const copy = fs.realpathSync(tempDir());
  for (const name of ['bin', 'src', 'package.json', 'package-lock.json']) fs.cpSync(path.join(root, name), path.join(copy, name), { recursive: true });
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(copy, 'node_modules'));
  const { dir, open } = setup(path.join(copy, 'bin', 'kittmux.js'));
  const s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('\x02', 'U');
  await s.sees(/already the newest/);
  const { conversation } = s.saved().workspaces[0].panes[0];
  fs.writeFileSync(path.join(dir, conversation), '');
  const app = path.join(copy, 'src', 'app', 'app.js');
  const good = fs.readFileSync(app, 'utf8');
  fs.writeFileSync(app, `${good}\nthis is a mistake`);
  await s.sees(/New version: click to restart/);
  await s.click('New version');
  await s.sees(/has a mistake, so this one keeps running: SyntaxError/);
  fs.writeFileSync(app, good);
  const start = path.join(copy, 'bin', 'kittmux.js');
  const starts = fs.readFileSync(start, 'utf8');
  fs.writeFileSync(start, `${starts}\nthis is a mistake`);
  await sleep(6500);
  await s.keys('\x02', 'U');
  await s.sees(/has a mistake[^]*SyntaxError/);
  fs.writeFileSync(start, starts);
  // Another package.
  const json = path.join(copy, 'package.json');
  const before = fs.readFileSync(json, 'utf8');
  fs.writeFileSync(json, before.replace('"dependencies": {', '"dependencies": { "not-there": "1.0.0",'));
  fs.writeFileSync(app, good);
  await sleep(6500);
  await s.keys('\x02', 'U');
  await s.sees(/Run "npm ci"/);
  fs.writeFileSync(json, before);
  fs.writeFileSync(app, good);
  const footer = path.join(copy, 'src', 'app', 'renderer.js');
  const hint = fs.readFileSync(footer, 'utf8');
  fs.writeFileSync(footer, hint.replace('then ? for keys', 'then ? for the NEW keys'));
  for (let i = 0; i < 2; i++) {
    await sleep(6500);
    await s.keys('\x02', 'U');
    await s.sees(i ? /the NEWER keys/ : /the NEW keys/);
    await s.sees(new RegExp(`args: --resume ${conversation.slice(0, 8)}`));
    if (!i) fs.writeFileSync(footer, hint.replace('then ? for keys', 'then ? for the NEWER keys'));
  }
  // A shell has to be agreed to.
  await s.keys('\x02', 'c', '5', '\r', '\r');
  await s.sees(/2 Shell/);
  fs.appendFileSync(app, '\n');
  await s.sees(/New version/);
  await s.keys('\x02', 'U');
  await s.sees(/Restart\? It stops what runs in the shells/);
  await s.keys('n');
  await s.quits();
});

test('kitty mode has cats, but not in sessions or the clipboard', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.click('⚙ Settings');
  await s.choose('Kitty mode');
  await s.keys('l', '\x1b');
  await s.sees(/\+ Mew session[^]*-\.-[^]*╭─ Ctrl/);
  await s.keys(...'echo working idle $((1+1))', '\r');
  await s.sees(/│working idle 2/);
  await s.drag([s.at('working idle 2')[0], s.at('working idle 2')[1]], [s.at('working idle 2')[0] + 13, s.at('working idle 2')[1]]);
  assert.equal(s.clipboard, 'working idle 2');
  await s.keys('\x02', 'x');
  await sleep(200);
  if (/Are you sure/.test(s.screen())) await s.keys('y');
  await s.sees(/o\.o[^]*No sessions yet, meow/);
  await s.quits();
});

test('the usage panel reads each tool, and copes when one fails', unix, async () => {
  const { dir, open } = setup();
  const result = 'You are using your subscription\n\nCurrent session: 34% used · 3h of 5h · resets Dec 15 at 9:40pm (America/Cordoba)\nCurrent week (all models): 95% used · day 6 of 7 · resets Dec 17 at 3pm (America/Cordoba)\n\nLast 24h · 395 requests · 7 sessions';
  fs.writeFileSync(path.join(dir, 'claude-usage'), JSON.stringify({ result }));
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 'u');
  await s.sees(/Claude Code *\n[^]*5 hours +█+░+ +34% used[^]*resets Dec 15 at 9:40pm/);
  await s.sees(/Week +█+░+ +95% used[^]*24 hours +395 requests/);
  await s.sees(/Antigravity[^]*Couldn't read usage/);
  const runs = () => fs.readFileSync(path.join(dir, 'agy-runs'), 'utf8').length;
  const before = runs();
  fs.writeFileSync(path.join(dir, 'agy-usage'), JSON.stringify({
    command: { data: { groups: [{ name: 'Gemini Models', buckets: [
      { window: 'weekly', remaining_fraction: 0.86, reset_time: '2026-12-19T21:55:53Z' }, { window: '5h', remaining_fraction: 1, reset_time: '2026-12-16T01:58:12Z' },
    ] }] } },
  }));
  await s.keys('r');
  await s.keys('\x02', 't'); // The to-do makes room.
  await s.sees(/Antigravity · Gemini Models[^]*5 hours +░+ +0% used *\n[^]*full quota available[^]*Week +█+░+ +14% used/);
  assert.equal(runs(), before * 2);
  await s.keys('\x02', 'u', '\x02', 'u'); // Reopening straight away shows what's known.
  await s.sees(/Gemini Models/);
  assert.equal(runs(), before * 2);
  await s.keys('\x1b');
  await s.click('⚙ Settings');
  await s.click('Show the Usage tab');
  await s.keys('\x1b');
  await sleep(100);
  assert.doesNotMatch(s.screen(), /Gemini Models/);
  await s.keys('\x02', 'u');
  await s.sees(/switched off in Settings/);
  // A tool that never answers isn't left running.
  fs.writeFileSync(path.join(dir, 'bin', 'agy'), `#!/bin/sh\necho $$ > "${dir}/stuck"\nexec sleep 60\n`, { mode: 0o755 });
  await s.click('⚙ Settings');
  await s.click('Show the Usage tab');
  await s.keys('\x1b');
  await sleep(100);
  await s.keys('\x02', 'u', 'r');
  await s.sees(/Reading…/);
  while (!fs.existsSync(path.join(dir, 'stuck'))) await sleep(20);
  await sleep(100);
  const stuck = Number(fs.readFileSync(path.join(dir, 'stuck'), 'utf8'));
  process.kill(stuck, 0);
  await s.quits();
  await sleep(100);
  assert.throws(() => process.kill(stuck, 0));

  // Nothing is asked while the tab doesn't fit, and it's read once it does.
  fs.writeFileSync(path.join(dir, 'bin', 'agy'), `#!/bin/sh\necho run >> "${dir}/agy-runs"\n`, { mode: 0o755 });
  const count = runs();
  const narrow = open();
  narrow.resize(80, 24);
  await narrow.sees(/1 Shell/);
  await sleep(1500);
  assert.doesNotMatch(narrow.screen(), /Usage/);
  const hidden = runs();
  narrow.resize(120, 30);
  await narrow.sees(/Couldn't read usage/);
  assert.deepEqual([hidden, runs()], [count, count + 4]);
  await narrow.quits();
});

test('a split goes to the right or below, as chosen after the tool', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  const tree = () => s.saved().workspaces[0].layout;
  // v starts on Right, but Below can still be chosen.
  await s.keys('\x02', 'v', '5');
  await s.sees(/Shell: where\?[^]*❯ 1 Right[^]*2 Below/);
  await s.keys('\x1b');
  await s.sees(/New session ─/);
  await s.keys('5', 'j');
  await s.sees(/❯ 2 Below/);
  await s.keys('\r');
  await s.sees(/which folder/);
  await s.keys('\x1b');
  await s.sees(/❯ 2 Below/);
  await s.keys('\r', '\r');
  await s.sees(/2 Shell/);
  assert.equal(tree().dir, 'col');
  // - starts on Below.
  await s.keys('\x02', '-', '5');
  await s.sees(/❯ 2 Below/);
  await s.keys('\r', '\r');
  await s.sees(/3 Shell/);
  assert.deepEqual([tree().b.dir, tree().b.a.id, tree().b.b.id], ['col', 2, 3]);
  // This one is now too low to split again, and c starts on what fits.
  await s.keys('\x02', 'c', '5');
  await s.sees(/❯ 1 Right[^]*2 Below +no room/);
  await s.keys('j', '2');
  await s.sees(/❯ 1 Right[^]*too small for that/);
  await s.keys('1', '\r');
  await s.sees(/4 Shell/);
  assert.equal(tree().b.b.dir, 'row');
  await s.quits();
});

test('the waiting list covers every workspace and goes to a session', unix, async () => {
  const { open } = setup();
  let s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('askl\r', '\x02', 'N', 'Other', '\r', '\r', '1', '\r');
  await s.sees(/▎Other/);
  await s.sees(/WAITING *│[^]*▲ Claude Code +now *│[^]*waiting · Main/);
  await s.keys('later\r', '\x02', 'v', '5', '\r', '\r');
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
  await sleep(100);
  await s.click('⚙ Settings');
  await s.click('Show the key reminder');
  await s.click('Show the waiting list');
  await s.keys('\x1b');
  await sleep(100);
  assert.doesNotMatch(s.screen(), /WAITING|then ─/);
  await s.quits();
  s = open();
  await s.sees(/▎Other/);
  await sleep(300);
  assert.doesNotMatch(s.screen(), /WAITING|then ─/);
  await s.quits();
});

test('tools outside PATH are found, and Settings can say where one is', unix, async () => {
  const { dir, open } = setup();
  const tool = (folder, says) => {
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
    fs.writeFileSync(path.join(dir, folder, 'codex'), `#!/bin/sh\necho ${says}\nread -r line\n`, { mode: 0o755 });
  };
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 'c', '3');
  await s.sees(/Codex CLI \(not found\)[^]*Set where it is in Settings/);
  await s.keys('\x1b');
  await sleep(100);
  tool('.local/bin', 'usual-one');
  await s.keys('\x02', 'c', '3', '\r', '\r');
  await s.sees(/usual-one/);

  tool('odd place', 'odd-one');
  await s.keys('\x02', 's');
  await s.sees(/Settings ─/);
  await s.choose('Codex CLI');
  await s.sees(/❯ Codex CLI +~\/\.local\/bin\/codex ›/);
  await s.keys('\r');
  await s.sees(/Where is Codex CLI\?[^]*Found .*codex/);
  await s.keys('\x15', 'nowhere', '\r');
  await s.sees(/There's no codex here/);
  // A pasted path can be the file itself, with quotes around it.
  await s.keys('\x15', `\x1b[200~"${path.join(dir, 'odd place', 'codex')}"\x1b[201~`);
  await s.sees(/Found .*odd place\/codex/);
  await s.keys('\r');
  await s.sees(/❯ Codex CLI +~\/odd place\/codex ›/);
  await s.keys('\x1b');
  await sleep(100);
  await s.keys('\x02', 'c', '3', '\r', '\r');
  await s.sees(/odd-one/);
  await s.quits();

  // It's remembered, and clearing it goes back to looking for it.
  s = open();
  await s.sees(/odd-one/);
  await s.keys('\x02', 's');
  await s.sees(/Settings ─/);
  await s.choose('Codex CLI');
  await s.keys('\r', '\x15');
  await s.sees(/Where is Codex CLI/);
  await s.keys('\r');
  await s.sees(/❯ Codex CLI +~\/\.local\/bin\/codex ›/);
  await s.keys('\x1b');
  await sleep(100);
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

test('everything clickable works', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.click('+ New session');
  await s.sees(/New session ─/);
  await s.click('5 Shell');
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

  await s.keys('\x02', 'v', '5', '\r', '\r');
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
  await s.keys('\x02', 'v', '5', '\r', '\r');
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

test('jumping to a waiting session keeps the done mark of the others', unix, async () => {
  const { open } = setup();
  const s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('\x02', 'v', '1', '\r', '\r');
  await s.sees(/2 Claude Code/);
  await s.keys('askl\r', '\x02', 'h', 'later\r', '\x02', 'N', 'Two', '\r', '\r', '\x1b');
  await s.sees(/▎Two/);
  await s.sees(/Main +1 waiting/);
  await sleep(1500); // The other one finishes too.
  await s.keys('\x02', 'o');
  await s.sees(/▎2 +▲ Claude Code/);
  await s.sees(/1 +✓ Claude Code/);
  await s.keys('\x02', 'o');
  await s.sees(/▎1 +○ Claude Code/);
  await s.quits();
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
  await s.choose('Theme');
  await s.keys('l');
  await s.sees(/❯ Theme +‹ Catppuccin Mocha ›/);
  assert.equal(saved().theme, 'catppuccin-mocha');
  await s.choose('Command key');
  await s.keys('l', '\x1b');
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
