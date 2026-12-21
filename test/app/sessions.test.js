import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session } from '../../src/terminal/session.js';
import { SHELL, bin, setup, unix } from '../helpers/window.js';

test('split, type, resize, zoom, quit and restore', unix, async () => {
  const { dir, open } = setup();
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('echo left-$((40+2))\r');
  await s.sees(/left-42/);
  await s.keys('\x02', 'v');
  await s.sees(/New session/);
  await s.keys(SHELL, '\r', '\r');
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
  await s.keys('\x02', 'v', SHELL, '\r', '\r');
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
  await s.keys(SHELL, '\r');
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

test('sessions start in the folder chosen in the browser', unix, async () => {
  const { dir, open } = setup();
  fs.mkdirSync(path.join(dir, 'proj', 'client a', 'café'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'proj', 'website'));
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 'c', SHELL, '\r');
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
  await s.keys('\x02', 'c', SHELL, '\r', '\x1b[D', '\x1b[D', 'web');
  await s.sees(/ website\//);
  await s.sees(/No folder at \S*\/web *│/);
  await s.keys('\r');
  await s.sees(/That folder doesn't exist/);
  await s.keys('\t', '\r');
  await s.sees(/3 Shell/);
  assert.equal(s.saved().workspaces[0].panes[2].cwd, path.join(dir, 'proj', 'website'));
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
  await s.sees(/Files +Plan +Prompts +Agents +Usage[^]*‹ 1 of 1[^]*can you look at the[^]*It is fine\./);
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

test('a session\'s title row shows how much of its context is used', unix, async () => {
  const { dir, open } = setup();
  const proj = fs.realpathSync(path.join(dir, 'proj'));
  const s = open('claude');
  await s.sees(/args: --session-id/);
  const { conversation } = s.saved().workspaces[0].panes[0];
  const logs = path.join(dir, '.claude', 'projects', proj.replace(/[^a-zA-Z0-9]/g, '-'));
  const log = path.join(logs, `${conversation}.jsonl`);
  const answer = (tokens) => `${JSON.stringify({ type: 'assistant', message: { content: [], usage: { input_tokens: 2, cache_read_input_tokens: tokens - 2 } } })}\n`;
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(log, `${JSON.stringify({ type: 'user', cwd: proj, message: { content: 'can you look at the parser of config.yaml please' } })}\n`);
  await s.sees(/1 Claude Code · \S+.* ○ idle/); // The log was read, and there's no answer yet.
  assert.doesNotMatch(s.screen(), /[■□]/);
  fs.appendFileSync(log, answer(124_000));
  await s.sees(/○ idle ■■■□□ 62% /);
  await s.click('⚙ Settings');
  await s.click('Name sessions by topic');
  await s.keys('\x1b');
  await s.sees(/▎1 +○ Claude Code/);
  fs.appendFileSync(log, answer(160_000));
  await s.sees(/1 Claude Code ○ idle ■■■■□ 80% /); // Also with automatic names off.
  // The Prompts tab reads the same log on its own, and only an answer's text makes it draw.
  await s.keys('\x02', 'm');
  await s.sees(/Prompts[^]*can you look at the/);
  fs.appendFileSync(log, answer(190_000));
  await s.sees(/○ idle ■■■■■ 95% /);
  await s.keys('\x02', 'm');
  s.resize(30, 30);
  await s.sees(/1 Claude Code ○ idle/);
  await sleep(300);
  assert.doesNotMatch(s.screen(), /[■□]/); // A narrow pane keeps the status.
  await s.quits();
});

test('a split goes to the right or below, as chosen after the tool', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  const tree = () => s.saved().workspaces[0].layout;
  // v starts on Right, but Below can still be chosen.
  await s.keys('\x02', 'v', SHELL);
  await s.sees(/Shell: where\?[^]*❯ 1 Right[^]*2 Below/);
  await s.keys('\x1b');
  await s.sees(/New session ─/);
  await s.keys(SHELL, 'j');
  await s.sees(/❯ 2 Below/);
  await s.keys('\r');
  await s.sees(/which folder/);
  await s.keys('\x1b');
  await s.sees(/❯ 2 Below/);
  await s.keys('\r', '\r');
  await s.sees(/2 Shell/);
  assert.equal(tree().dir, 'col');
  // - starts on Below.
  await s.keys('\x02', '-', SHELL);
  await s.sees(/❯ 2 Below/);
  await s.keys('\r', '\r');
  await s.sees(/3 Shell/);
  assert.deepEqual([tree().b.dir, tree().b.a.id, tree().b.b.id], ['col', 2, 3]);
  // This one is now too low to split again, and c starts on what fits.
  await s.keys('\x02', 'c', SHELL);
  await s.sees(/❯ 1 Right[^]*2 Below +no room/);
  await s.keys('j', '2');
  await s.sees(/❯ 1 Right[^]*too small for that/);
  await s.keys('1', '\r');
  await s.sees(/4 Shell/);
  assert.equal(tree().b.b.dir, 'row');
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

test('an AI tool started by hand in a shell gets no status', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('claude by hand\r');
  await s.sees(/args: by hand/);
  await s.keys('work\r');
  await sleep(1500);
  assert.doesNotMatch(s.screen(), /working|waiting|done|idle/);
  await s.keys('ask\r');
  await s.sees(/enter to confirm/);
  await sleep(1500);
  assert.doesNotMatch(s.screen(), /working|waiting|done|idle/);
  await s.keys('\x04');
  await s.quits();
});

test('--fresh starts empty, and keeps the saved layout aside', unix, async () => {
  const { dir, open } = setup();
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.quits();
  const saved = fs.readFileSync(path.join(dir, 'state', 'state.json'), 'utf8');
  s = open('--fresh');
  await s.sees(/New session ─/);
  assert.doesNotMatch(s.screen(), /1 Shell/);
  await s.keys('\x1b');
  await s.sees(/No sessions/);
  assert.equal(fs.readFileSync(path.join(dir, 'state', 'state.previous.json'), 'utf8'), saved);
  await s.keys('q');
  assert.equal(await s.exited, 0);
});
