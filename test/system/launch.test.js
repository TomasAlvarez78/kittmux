import test from 'node:test';
import assert from 'node:assert/strict';
import { findExecutable, resolveCommand, toSpawn } from '../../src/system/launch.js';

const win = (files, env) => ({
  platform: 'win32',
  env: { Path: 'C:\\npm;C:\\bin', PATHEXT: '.COM;.EXE;.BAT;.CMD;.JS', ComSpec: 'C:\\Windows\\System32\\cmd.exe', ...env },
  exists: (f) => files.includes(f),
});

test('Windows: picks the .cmd shim, never the extensionless script', () => {
  assert.equal(findExecutable('codex', win(['C:\\npm\\codex', 'C:\\npm\\codex.cmd'])), 'C:\\npm\\codex.cmd');
  assert.equal(findExecutable('codex', win(['C:\\npm\\codex', 'C:\\npm\\codex.js'])), null);
});

test('Windows: .exe wins over .cmd in the same folder', () => {
  assert.equal(findExecutable('claude', win(['C:\\npm\\claude.cmd', 'C:\\npm\\claude.exe'])), 'C:\\npm\\claude.exe');
});

test('relative PATH entries are ignored', () => {
  assert.equal(findExecutable('x', win(['.\\x.exe', 'x.exe'], { Path: '.;;' })), null);
  assert.equal(findExecutable('x', { platform: 'linux', env: { PATH: '.::bin' }, exists: () => true }), null);
});

test('Windows: .cmd runs through cmd.exe with a quoted path', () => {
  const r = resolveCommand('codex', ['resume', '--last'], win(['C:\\my bin\\codex.cmd'], { Path: 'C:\\my bin' }));
  assert.equal(r.file, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(r.args, '/d /s /c ""C:\\my bin\\codex.cmd" resume --last"');
});

test('Windows: arguments cmd.exe could interpret are refused', () => {
  for (const bad of ['a&b', '%PATH%', 'a b', '"', 'a|b', 'a^b']) {
    assert.throws(() => toSpawn('C:\\x.cmd', [bad], { platform: 'win32', env: {} }), /Unsafe argument/);
  }
});

test('executables start directly', () => {
  assert.deepEqual(toSpawn('/bin/x', ['a b'], { platform: 'linux' }), { file: '/bin/x', args: ['a b'] });
});
