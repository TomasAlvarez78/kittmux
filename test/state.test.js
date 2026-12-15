import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findAgent } from '../src/agents/index.js';
import { Store } from '../src/state.js';

const store = () => new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'kittmux-test-')));
const workspace = {
  id: 1,
  name: 'Main',
  cwd: '/a',
  layout: { dir: 'row', ratio: 0.5, a: { id: 1 }, b: { id: 2 } },
  panes: [
    { id: 1, agent: 'claude', cwd: '/a', conversation: '0cb916db-26aa-40f2-86b5-1ba81b225fd2' },
    { id: 2, agent: null, cwd: '/b', conversation: null },
  ],
  focused: 1,
  zoomed: false,
};
const state = { active: 1, workspaces: [workspace] };

test('saves and loads', () => {
  const s = store();
  assert.deepEqual(s.load(), { state: null });
  s.lock();
  s.save(state);
  assert.deepEqual(s.load().state, { version: 2, ...state });
});

test('version 1 becomes one workspace, and the old file is kept', () => {
  const s = store();
  const { id, name, cwd, ...old } = workspace;
  const raw = JSON.stringify({ version: 1, ...old, sidebar: false });
  fs.writeFileSync(s.file, raw);
  assert.deepEqual(s.load(), { state: { version: 2, ...state }, sidebarHidden: true });
  assert.equal(fs.readFileSync(path.join(s.dir, 'state.v1.json'), 'utf8'), raw);
  fs.writeFileSync(s.file, JSON.stringify({ version: 1, layout: null, panes: [], focused: null, zoomed: false }));
  assert.equal(s.load().state.workspaces[0].name, 'Main');
});

test('unusable files are kept aside', () => {
  const broken = (changes) => JSON.stringify({ version: 2, active: 1, workspaces: [{ ...workspace, ...changes }] });
  const bad = [
    '{"version":1,',
    '{}',
    'null',
    '{"version":1}',
    '{"version":2,"workspaces":[]}',
    '{"version":2,"workspaces":[null]}',
    broken({ layout: { id: 1 } }),
    broken({ name: ' ' }),
    broken({ panes: [null] }),
    broken({ panes: [{ ...workspace.panes[0], conversation: '--dangerous' }, workspace.panes[1]] }),
    JSON.stringify({ version: 2, active: 1, workspaces: [workspace, workspace] }),
  ];
  for (const raw of bad) {
    const s = store();
    fs.writeFileSync(s.file, raw);
    const { state: loaded, problem } = s.load();
    assert.equal(loaded, null, raw);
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
