import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { antigravityPlans } from '../../src/agents/antigravity/plans.js';
import { parseAntigravity } from '../../src/agents/antigravity/usage.js';
import { claudePlans } from '../../src/agents/claude/plans.js';
import { parseClaude } from '../../src/agents/claude/usage.js';
import { copilotPlans } from '../../src/agents/copilot/plans.js';
import { copilotUsage } from '../../src/agents/copilot/usage.js';
import { tempDir } from '../helpers/temp.js';

const id = '0cb916db-26aa-40f2-86b5-1ba81b225fd2';
const other = '1cb916db-26aa-40f2-86b5-1ba81b225fd2';
let home;
beforeEach(() => {
  home = tempDir();
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  delete process.env.CLAUDE_CONFIG_DIR;
  delete process.env.COPILOT_HOME;
});
const write = (file, text) => {
  const full = path.join(home, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
  return full;
};

test('Claude plans with older names are found through the transcript', () => {
  const session = { conversation: id, cwd: '/Users/me/my.app' };
  assert.deepEqual(claudePlans(session).plans, []);
  const plan = write('.claude/plans/happy-owl.md', '# Plan');
  const log = write(`.claude/projects/-Users-me-my-app/${id}.jsonl`, '{"a":1}\n');
  assert.deepEqual(claudePlans(session).plans, []);
  const line = JSON.stringify({ planFilePath: plan });
  fs.appendFileSync(log, line.slice(0, 20)); // Half written.
  assert.deepEqual(claudePlans(session).plans, []);
  fs.appendFileSync(log, `${line.slice(20)}\n`);
  assert.deepEqual(claudePlans(session).plans.map((p) => p.file), [plan]);
  assert.deepEqual(claudePlans(session).plans.map((p) => p.file), [plan]);
});

test('an empty Copilot plan is no plan', () => {
  const file = write(`.copilot/session-state/${id}/plan.md`, '');
  assert.deepEqual(copilotPlans({ conversation: id }).plans, []);
  fs.writeFileSync(file, 'x');
  assert.equal(copilotPlans({ conversation: id }).plans[0].file, file);
});

test('Antigravity plans come from the conversation used last in the folder', () => {
  const entry = (conversationId, timestamp, workspace = '/p') => `${JSON.stringify({ conversationId, timestamp, workspace })}\n`;
  write('.gemini/antigravity-cli/history.jsonl', `${entry(other, 100) + entry(id, 200) + entry(undefined, 300) + entry(other, 400, '/q')}{"half`);
  const plan = write(`.gemini/antigravity-cli/brain/${id}/implementation_plan.md`, 'x');
  write(`.gemini/antigravity-cli/brain/${id}/walkthrough.md`, 'x');
  write(`.gemini/antigravity-cli/brain/${other}/implementation_plan.md`, 'x');
  const found = (options) => antigravityPlans({ cwd: '/p', since: 0, ...options });
  assert.deepEqual(found().plans.map((p) => p.file), [plan]);
  assert.equal(found().note, '');
  assert.match(found({ shared: true }).note, /share this folder/);
  // A session that just started doesn't show the plan of the one before it.
  assert.deepEqual(found({ since: 250 }).plans, []);
  write('.gemini/antigravity-cli/history.jsonl', entry('../../etc', 500));
  assert.deepEqual(found().plans, []);
});

test('usage in an unknown format is an error, not a zero', () => {
  assert.throws(() => parseClaude('{"result":"Please log in"}'));
  assert.throws(() => parseClaude('oops'));
  assert.throws(() => parseAntigravity('{"command":{"data":{"groups":[]}}}'));
  const [{ rows }] = parseClaude(JSON.stringify({ result: 'Current week (Opus): 7.5% used' }));
  assert.deepEqual(rows, [{ label: 'Week (Opus)', used: 0.075, resets: '' }]);
});

test('Copilot credits are added up by day, once each', async () => {
  const now = new Date(2026, 11, 15, 12).getTime();
  const hour = 3600_000;
  const record = (usageId, ago, credits) => `${JSON.stringify({
    type: 'session.usage_record', timestamp: new Date(now - ago * hour).toISOString(),
    data: { usage: { accounting: { usageId }, copilotUsage: { totalNanoAiu: credits * 1e9 } } },
  })}\n`;
  const file = write(`.copilot/session-state/${id}/events.jsonl`, `${record('a', 1, 2) + record('a', 1, 2) + record('b', 30, 3) + record('c', 24 * 9, 50)}{"type":"session.usage_record"`);
  fs.utimesSync(file, now / 1000, now / 1000);
  const [{ rows }] = await copilotUsage(now);
  assert.deepEqual(rows.map((r) => r.text), ['2.00 credits', '5.00 credits']);
});
