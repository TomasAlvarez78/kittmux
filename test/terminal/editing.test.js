import assert from 'node:assert/strict';
import test from 'node:test';
import { editAction, lineKey } from '../../src/terminal/editing-keys.js';
import { Line } from '../../src/ui/line.js';
import { usualKey } from '../../src/terminal/keys.js';

const key = (raw) => ({ type: 'key', ...usualKey(raw) });
const line = (raw, options) => lineKey(key(raw), options);

test('AI tools and shells get the editing keys they know', () => {
  for (const mod of [3, 5]) {
    assert.deepEqual([`\x1b[1;${mod}D`, `\x1b[1;${mod}C`, `\x1b[127;${mod}u`, `\x1b[3;${mod}~`].map((k) => line(k)), ['\x1bb', '\x1bf', '\x1b\x7f', '\x1bd']);
  }
  assert.deepEqual(['\x1b[1;9D', '\x1b[1;9C', '\x1b[127;9u', '\x1b[3;9~'].map((k) => line(k)), ['\x1b[H', '\x1b[F', '\x15', '\x0b']);
  assert.deepEqual(['\x1b[1;9D', '\x1b[1;9C'].map((k) => line(k, { shell: true })), ['\x01', '\x05']);
  assert.deepEqual(['\x1b[1;2D', '\x1b[1;2C', '\x1b[1;2H', '\x1b[1;2F'].map((k) => line(k)), ['\x1b[D', '\x1b[C', '\x1b[H', '\x1b[F']);
  // With Caps Lock on.
  assert.equal(line('\x1b[1;67D'), '\x1bb');
  // These have their own meaning in the tools.
  for (const raw of ['a', '\x1b[D', '\x1b[H', '\x1b[3~', '\x7f', '\x01', '\x17', '\x03', '\x1a', '\x1b[1;2A', '\x1b[1;5B', '\x1b[Z', '\x1bb', '\x1b[99;9u']) assert.equal(line(raw), null, JSON.stringify(raw));
  assert.equal(lineKey({ type: 'paste', text: 'x' }), null);
});

test('PowerShell gets its own', () => {
  const ps = (raw) => line(raw, { powershell: true });
  assert.deepEqual([ps('\x1b[1;3D'), ps('\x1b[1;5D'), ps('\x1b[127;5u'), ps('\x1b[1;9D'), ps('\x1b[1;2D')], ['\x1b[1;5D', '\x1b[1;5D', '\b', '\x1b[H', null]);
});

test('a text box has a cursor', () => {
  const box = new Line('uno dos');
  const press = (...raws) => raws.forEach((raw) => { const a = editAction(key(raw)); if (a) box.act(a); else box.insert(raw); });
  press('\x1b[1;3D', 'y ', '\x1b[1;9D', '\x1b[3~', '\x1b[1;9C', '!');
  assert.equal(box.value, 'no y dos!');
  press('\x1b[D', '\x1b[127;9u');
  assert.equal(box.value, '!');
  press('\x1b[A', '\x1a', '\x1b[F', '\x7f', '\x7f');
  assert.equal(box.value, '');
});
