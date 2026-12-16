import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session } from '../../src/terminal/session.js';

const node = (script, options) => new Session({ file: process.execPath, args: ['-e', script], ...options });

async function until(check, ms = 10_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(30)) if (check()) return;
  assert.fail('Timed out waiting');
}

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

test('tracks the screen, title and exit code', async () => {
  const s = node("process.stdout.write('\\x1b]0;hi\\x07\\x1b[31mred\\x1b[0m \\u6f22'); process.exit(3)");
  assert.equal(await s.exited, 3);
  assert.match(s.text(), /red 漢/);
  assert.equal(s.title, 'hi');
  await s.close();
});

test('answers cursor position queries', async () => {
  const s = node("process.stdin.setRawMode(true); process.stdin.once('data', d => { console.log(JSON.stringify(String(d))); process.exit() }); process.stdout.write('\\x1b[6n')");
  await s.exited;
  assert.match(s.text(), /\[\d+;\d+R/);
  await s.close();
});

test('close ends a process that ignores SIGHUP, and its child', async () => {
  const s = node(`process.on('SIGHUP', () => {});
    const c = require('child_process').spawn(process.execPath, ['-e', "process.on('SIGHUP', () => {}); setInterval(() => {}, 1e3)"], { stdio: 'ignore' });
    console.log('child=' + c.pid); setInterval(() => {}, 1e3)`);
  await until(() => /child=\d+/.test(s.text()));
  const child = Number(s.text().match(/child=(\d+)/)[1]);
  await s.close();
  await until(() => !alive(s.pty.pid) && !alive(child), 3000);
});
