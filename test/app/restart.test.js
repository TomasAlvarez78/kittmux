import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { tempDir } from '../helpers/temp.js';
import { SHELL, bin, setup, unix } from '../helpers/window.js';

// Each new version waits for kittmux to notice it, and its message to go, so this takes longer than most.
test('it offers to restart when its code changes, and only if the new code works', { ...unix, timeout: 150_000 }, async () => {
  const root = path.join(path.dirname(bin), '..');
  const copy = fs.realpathSync(tempDir());
  for (const name of ['bin', 'src', 'package.json', 'package-lock.json']) fs.cpSync(path.join(root, name), path.join(copy, name), { recursive: true });
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(copy, 'node_modules'));
  const { dir, open } = setup(path.join(copy, 'bin', 'kittmux.js'));
  const s = open('claude');
  await s.sees(/args: --session-id/);
  // kittmux offers the new code once it has looked at it twice, every few seconds, and when no message hides the offer.
  const ready = () => s.sees(/New version: click to restart/, 40_000);
  await s.keys('\x02', 'U');
  await s.sees(/already the newest/);
  const { conversation } = s.saved().workspaces[0].panes[0];
  fs.writeFileSync(path.join(dir, conversation), '');
  const app = path.join(copy, 'src', 'app', 'app.js');
  const good = fs.readFileSync(app, 'utf8');
  fs.writeFileSync(app, `${good}\nthis is a mistake`);
  await s.sees(/New version: click to restart/);
  await s.click('New version');
  await s.sees(/has a mistake, so this one keeps running: SyntaxError/);
  fs.writeFileSync(app, good);
  const start = path.join(copy, 'bin', 'kittmux.js');
  const starts = fs.readFileSync(start, 'utf8');
  fs.writeFileSync(start, `${starts}\nthis is a mistake`);
  await ready();
  await s.keys('\x02', 'U');
  await s.sees(/has a mistake[^]*SyntaxError/);
  fs.writeFileSync(start, starts);
  // Another package.
  const json = path.join(copy, 'package.json');
  const before = fs.readFileSync(json, 'utf8');
  fs.writeFileSync(json, before.replace('"dependencies": {', '"dependencies": { "not-there": "1.0.0",'));
  fs.writeFileSync(app, good);
  await ready();
  await s.keys('\x02', 'U');
  await s.sees(/Run "npm ci"/);
  fs.writeFileSync(json, before);
  fs.writeFileSync(app, good);
  const footer = path.join(copy, 'src', 'app', 'renderer.js');
  const hint = fs.readFileSync(footer, 'utf8');
  fs.writeFileSync(footer, hint.replace('then ? for keys', 'then ? for the NEW keys'));
  for (let i = 0; i < 2; i++) {
    await ready();
    await s.keys('\x02', 'U');
    await s.sees(i ? /the NEWER keys/ : /the NEW keys/);
    await s.sees(new RegExp(`args: --resume ${conversation.slice(0, 8)}`));
    if (!i) fs.writeFileSync(footer, hint.replace('then ? for keys', 'then ? for the NEWER keys'));
  }
  // A shell has to be agreed to.
  await s.keys('\x02', 'c', SHELL, '\r', '\r');
  await s.sees(/2 Shell/);
  fs.appendFileSync(app, '\n');
  await s.sees(/New version/);
  await s.keys('\x02', 'U');
  await s.sees(/Restart\? It stops what runs in the shells/);
  await s.keys('n');
  await s.quits();
});
