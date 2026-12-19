import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { claudeSubagents } from '../../src/agents/claude/subagents.js';
import { tempDir } from '../helpers/temp.js';

const id = '0cb916db-26aa-40f2-86b5-1ba81b225fd2';
const session = { conversation: id, cwd: '/Users/me/my.app' };
let folder;
beforeEach(() => {
  const home = tempDir();
  process.env.CLAUDE_CONFIG_DIR = path.join(home, '.claude');
  folder = path.join(home, `.claude/projects/-Users-me-my-app/${id}/subagents`);
});
const agent = (name, note, minutesAgo) => {
  fs.mkdirSync(folder, { recursive: true });
  const meta = path.join(folder, `agent-${name}.meta.json`);
  fs.writeFileSync(meta, typeof note === 'string' ? note : JSON.stringify(note));
  const log = path.join(folder, `agent-${name}.jsonl`);
  fs.writeFileSync(log, '{"type":"user"}\n');
  const time = new Date(Date.now() - minutesAgo * 60_000);
  fs.utimesSync(log, time, time);
};
const seen = () => claudeSubagents(session).agents.map(({ id: name, type, description, status }) => [name, type, description, status]);

test('Claude subagents are listed newest first, running or done', () => {
  assert.deepEqual(claudeSubagents(session), { agents: [], error: '' });
  agent('a1', { agentType: 'code-reviewer', description: 'Review the parser', finished: true }, 5);
  agent('b2', { agentType: 'general-purpose', description: 'Find the tests' }, 1);
  assert.deepEqual(seen(), [['b2', 'general-purpose', 'Find the tests', 'running'], ['a1', 'code-reviewer', 'Review the parser', 'done']]);
  // It finishes.
  agent('b2', { agentType: 'general-purpose', description: 'Find the tests', finished: true }, 0);
  assert.equal(seen()[0][3], 'done');
  // Running ones go first, however old.
  agent('c3', { agentType: 'Explore', description: 'Look around' }, 8);
  assert.deepEqual(seen().map(([name]) => name), ['c3', 'b2', 'a1']);
});

test('a note is read again only when it changes', () => {
  agent('e5', { agentType: 'Plan', description: 'aaaa', finished: true }, 1);
  const meta = path.join(folder, 'agent-e5.meta.json');
  const time = new Date(Date.now() - 120_000);
  fs.utimesSync(meta, time, time);
  assert.equal(seen()[0][2], 'aaaa');
  fs.writeFileSync(meta, JSON.stringify({ agentType: 'Plan', description: 'bbbb', finished: true }));
  fs.utimesSync(meta, time, time);
  assert.equal(seen()[0][2], 'aaaa');
  fs.writeFileSync(meta, JSON.stringify({ agentType: 'Plan', description: 'bbbbb', finished: true }));
  assert.equal(seen()[0][2], 'bbbbb');
});

test('a subagent that went quiet without finishing has stopped', () => {
  agent('c3', { agentType: 'Explore', description: 'Look around' }, 30);
  assert.equal(seen()[0][3], 'stopped');
});

test('notes that are broken, half written, too big or of another shape are left out', () => {
  agent('ok', { agentType: 'Plan', description: 'Plan it', finished: true }, 2);
  agent('half', '{"agentType":"Plan","descr', 1);
  agent('big', JSON.stringify({ agentType: 'Plan', description: 'x'.repeat(100_000) }), 1);
  agent('odd', { type: 'Plan' }, 1);
  agent('list', [1, 2], 1);
  agent('empty', '', 1);
  fs.writeFileSync(path.join(folder, 'notes.txt'), 'not a subagent');
  assert.deepEqual(seen(), [['ok', 'Plan', 'Plan it', 'done']]);
  // A description that isn't text is no description.
  agent('num', { agentType: 'Plan', description: 7 }, 0);
  assert.deepEqual(seen()[0], ['num', 'Plan', '', 'running']);
});

test('the conversation of a subagent is never read', () => {
  agent('d4', { agentType: 'Plan', description: 'Plan it' }, 0);
  const log = path.join(folder, 'agent-d4.jsonl');
  fs.chmodSync(log, 0o000);
  try {
    assert.equal(seen()[0][3], 'running');
  } finally {
    fs.chmodSync(log, 0o644);
  }
});
