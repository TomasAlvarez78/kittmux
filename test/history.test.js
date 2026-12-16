import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { claudeCurrent } from '../src/history.js';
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
