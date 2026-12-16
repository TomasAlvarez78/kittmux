import test from 'node:test';
import assert from 'node:assert/strict';
import { shellCandidates, stateDir } from '../../src/system/platform.js';

test('state folder follows each system', () => {
  assert.equal(stateDir({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\L' }, home: 'C:\\U' }), 'C:\\L\\kittmux');
  assert.equal(stateDir({ platform: 'darwin', env: {}, home: '/Users/a' }), '/Users/a/.local/state/kittmux');
  assert.equal(stateDir({ platform: 'linux', env: { XDG_STATE_HOME: '/x' }, home: '/home/a' }), '/x/kittmux');
  assert.equal(stateDir({ platform: 'linux', env: { XDG_STATE_HOME: 'rel' }, home: '/home/a' }), '/home/a/.local/state/kittmux');
});

test('shells follow each system', () => {
  assert.equal(shellCandidates({ platform: 'win32', env: {} })[0].name, 'pwsh');
  assert.deepEqual(shellCandidates({ platform: 'darwin', env: { SHELL: '/bin/zsh' } })[0], { name: '/bin/zsh', args: ['-l'] });
  assert.deepEqual(shellCandidates({ platform: 'linux', env: {} })[0], { name: '/bin/bash', args: [] });
});
