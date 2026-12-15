import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session } from '../src/session.js';

const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'kittmux.js');

async function until(check, what) {
  for (const end = Date.now() + 15_000; Date.now() < end; await sleep(50)) if (check()) return;
  assert.fail(`Timed out waiting for ${what}`);
}

test('runs a shell end to end, follows resizes and passes on the exit code', { skip: process.platform === 'win32' }, async () => {
  const s = new Session({ file: process.execPath, args: [bin], cols: 80, rows: 24, env: { ...process.env, SHELL: '/bin/sh' } });
  await sleep(1000);
  s.write('echo out-$((40+2))\r');
  await until(() => s.text().includes('out-42'), 'command output');
  s.resize(61, 17);
  await sleep(300);
  s.write('stty size\r');
  await until(() => s.text().includes('17 61'), 'the new size');
  s.write('exit 5\r');
  assert.equal(await Promise.race([s.exited, sleep(5000, 'timeout')]), 5);
  await s.close();
});

test('rejects unknown commands', async () => {
  const s = new Session({ file: process.execPath, args: [bin, 'nope'] });
  assert.equal(await s.exited, 1);
  assert.match(s.text(), /Unknown command: nope/);
  await s.close();
});
