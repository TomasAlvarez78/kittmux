import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setup, unix } from '../helpers/window.js';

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
