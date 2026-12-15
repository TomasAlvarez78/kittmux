import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findAgent } from '../src/agents/index.js';
import { Store } from '../src/state.js';

const store = () => new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'kittmux-test-')));
const state = {
  layout: { dir: 'row', ratio: 0.5, a: { id: 1 }, b: { id: 2 } },
  panes: [
    { id: 1, agent: 'claude', cwd: '/a', conversation: '0cb916db-26aa-40f2-86b5-1ba81b225fd2' },
    { id: 2, agent: null, cwd: '/b', conversation: null },
  ],
  focused: 1, zoomed: false, sidebar: true,
};

test('saves and loads', () => {
  const s = store();
  assert.deepEqual(s.load(), { state: null });
  s.lock();
  s.save(state);
  assert.deepEqual(s.load().state, { version: 1, ...state });
});

test('unusable files are kept aside', () => {
  const bad = [
    '{"version":1,',
    '{}',
    JSON.stringify({ version: 1, ...state, layout: { id: 1 } }),
    JSON.stringify({ version: 1, ...state, panes: [{ ...state.panes[0], conversation: '--dangerous' }, state.panes[1]] }),
  ];
  for (const raw of bad) {
    const s = store();
    fs.writeFileSync(s.file, raw);
    const { state: loaded, problem } = s.load();
    assert.equal(loaded, null);
    assert.match(problem, /kept as/);
    assert.equal(fs.readFileSync(`${s.file}.bad`, 'utf8'), raw);
  }
});

test('only one window saves, and a stale lock is replaced', () => {
  const a = store();
  const b = new Store(a.dir);
  assert.equal(a.lock(), null);
  assert.equal(b.lock(), process.pid);
  b.save(state);
  assert.equal(fs.existsSync(a.file), false);
  b.unlock(); // Must not release the other window's lock.
  assert.equal(b.lock(), process.pid);
  a.unlock();
  fs.writeFileSync(a.lockFile, '99999999');
  assert.equal(b.lock(), null);
});

test('resume commands', () => {
  const args = (tool, shared) => findAgent(tool).resume('ID', shared);
  assert.deepEqual(args('claude', true), ['--resume', 'ID']);
  assert.deepEqual(args('copilot', true), ['--session-id', 'ID']);
  assert.deepEqual([args('codex', false), args('codex', true)], [['resume', '--last'], ['resume']]);
  assert.deepEqual([args('agy', false), args('gemini', true)], [['--continue'], []]);
  assert.equal(findAgent(null), null);
});
