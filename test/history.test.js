import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { antigravityHistory, claudeCurrent, claudeHistory, copilotHistory } from '../src/history.js';
import { findAgent } from '../src/agents/index.js';
import { tempDir } from './temp.js';

const id = '12345678-aaaa-bbbb-cccc-1234567890ab';

test('the conversation a running Claude is in comes from its own note, if it can be trusted', () => {
  const home = process.env.CLAUDE_CONFIG_DIR = tempDir();
  const file = path.join(home, 'sessions', '77.json');
  fs.mkdirSync(path.dirname(file));
  assert.equal(claudeCurrent(77, 5000), null);
  const note = { pid: 77, sessionId: id, startedAt: 6000 };
  const read = (value) => {
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    return claudeCurrent(77, 5000);
  };
  assert.equal(read(note), id);
  // Left by an older process, of another one, damaged, or in another format.
  for (const bad of [{ ...note, startedAt: 10 }, { ...note, pid: 78 }, { ...note, sessionId: '../x' }, { pid: 77 }, '{', 'null', '']) {
    assert.equal(read(bad), null);
  }
});

const line = (o) => `${JSON.stringify(o)}\n`;
const put = (file, text, age = 0) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const time = Date.now() / 1000 - age;
  fs.utimesSync(file, time, time);
};
const other = (n) => `${String(n).repeat(8)}-aaaa-bbbb-cccc-1234567890ab`;

test('Claude conversations have a title and the folder they started in', () => {
  const home = process.env.CLAUDE_CONFIG_DIR = tempDir();
  assert.deepEqual(claudeHistory(), []);
  const cwd = tempDir();
  const logs = path.join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const user = (content, more) => line({ type: 'user', cwd, entrypoint: 'cli', message: { content }, ...more });
  const title = (aiTitle) => line({ type: 'ai-title', aiTitle });
  const long = user('x'.repeat(5000)).repeat(60);
  put(path.join(logs, `${other(1)}.jsonl`), user('first') + title('Old') + long + title('New\nname\x1b[31m'), 5);
  put(path.join(logs, `${other(2)}.jsonl`), user('<command>') + user([{ type: 'text', text: 'Asked this' }]) + user('later', { cwd: `${cwd}/sub` }), 10);
  put(path.join(logs, `${other(3)}.jsonl`), user('by a program', { entrypoint: 'sdk-cli' }));
  put(path.join(logs, `${other(4)}.jsonl`), '{"damaged\n');
  put(path.join(logs, `${other(5)}.jsonl`), '');
  put(path.join(logs, 'not-an-id.jsonl'), user('x'));
  put(path.join(home, 'projects', '-gone', `${other(6)}.jsonl`), line({ type: 'user', cwd: '/gone', message: { content: 'x' } }));
  put(path.join(home, 'sessions', '1.json'), line({ pid: process.pid, sessionId: other(2) }));
  const found = claudeHistory();
  assert.deepEqual(found.map((c) => [c.id[0], c.title, c.cwd, c.busy]), [['1', 'New name [31m', cwd, false], ['2', 'Asked this', cwd, true]]);
});

test('Copilot and Antigravity conversations', (t) => {
  const home = tempDir();
  t.mock.method(os, 'homedir', () => home);
  process.env.COPILOT_HOME = path.join(home, 'copilot');
  assert.deepEqual([copilotHistory(), antigravityHistory()], [[], []]);
  const cwd = tempDir();
  const session = (n, about, events) => {
    const folder = path.join(home, 'copilot', 'session-state', other(n));
    put(path.join(folder, 'workspace.yaml'), about);
    if (events) put(path.join(folder, 'events.jsonl'), events, n);
  };
  const asked = line({ type: 'user.message', data: { content: 'Explain it' } });
  session(1, `id: x\ncwd: ${JSON.stringify(cwd)}\nname: 'It''s named'\n`, asked);
  session(2, `cwd: ${cwd}\n`, asked);
  session(3, `cwd: ${cwd}\nname: Never used\n`, line({ type: 'session.start' }));
  session(4, `cwd: ${cwd}\n`);
  assert.deepEqual(copilotHistory().map((c) => [c.title, c.cwd]), [['It\'s named', cwd], ['Explain it', cwd]]);

  const agy = path.join(home, '.gemini', 'antigravity-cli');
  const said = (n, display, timestamp, more) => line({ conversationId: other(n), display, timestamp, workspace: cwd, ...more });
  put(path.join(agy, 'history.jsonl'), said(1, '/usage', 1, { type: 'slash_command' }) + said(1, 'Hello', 2) + said(2, 'Newer', 5)
    + said(1, 'again', 9) + said(3, 'deleted', 10) + said(4, '/x', 11, { type: 'slash_command' }) + '{"conversationId"');
  for (const n of [1, 2, 4]) put(path.join(agy, 'conversations', `${other(n)}.db`), '');
  assert.deepEqual(antigravityHistory().map((c) => [c.title, c.time]), [['Hello', 9], ['Newer', 5]]);
});

test('an exact Antigravity conversation is resumed by its id', () => {
  const { resume } = findAgent('agy');
  assert.deepEqual([resume(id, true, true), resume(id, false), resume(id, true)], [['--conversation', id], ['--continue'], []]);
});
