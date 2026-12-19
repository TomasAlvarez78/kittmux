import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { SHELL, setup, unix } from '../helpers/window.js';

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
  await s.keys('\x02', '-', SHELL, '\r', '\r');
  await s.sees(/This isn't an AI session/);
  await s.click('1  ');
  await s.sees(/Better step/);
  await s.quits();
});

test('the agents panel shows the subagents of the Claude session', unix, async () => {
  const { dir, open } = setup();
  const s = open('claude');
  await s.sees(/args: --session-id/);
  await s.keys('\x02', 'a');
  await s.sees(/No subagents in this session yet/);
  const { conversation, cwd } = s.saved().workspaces[0].panes[0];
  const folder = path.join(dir, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), conversation, 'subagents');
  fs.mkdirSync(folder, { recursive: true });
  const note = (finished) => JSON.stringify({ agentType: 'code-reviewer', description: 'Review the parser', ...(finished && { finished }) });
  fs.writeFileSync(path.join(folder, 'agent-a1.meta.json'), note(false));
  fs.writeFileSync(path.join(folder, 'agent-a1.jsonl'), '{}\n');
  await s.sees(/1 subagent, 1 running[^]*● code-reviewer[^]*running · Review the parser/);
  fs.writeFileSync(path.join(folder, 'agent-a1.meta.json'), note(true));
  await s.sees(/✓ code-reviewer[^]*done · Review the parser/);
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
  await s.sees(/Files +Plan +Prompts +Agents +Usage[^]*── TODO\.md · Saved ─+ × ─/);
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
