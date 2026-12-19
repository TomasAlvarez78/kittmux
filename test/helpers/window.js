import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { agents } from '../../src/agents/index.js';
import { Session } from '../../src/terminal/session.js';
import { tempDir } from './temp.js';

export const bin = path.join(import.meta.dirname, '..', '..', 'bin', 'kittmux.js');
export const unix = { skip: process.platform === 'win32' && 'uses Unix shells' };

/** The key that picks a shell when starting a session: it comes after the AI tools. */
export const SHELL = String(agents.length + 1);

// A failed test must not leave its windows open, or the test run never ends.
const opened = [];
afterEach(() => Promise.all(opened.splice(0).map((s) => s.close())));

/** Makes a place with stand-ins for the AI tools, and `open` to run kittmux in it as a user would. */
export function setup(program = bin) {
  const dir = fs.realpathSync(tempDir());
  const tools = path.join(dir, 'bin');
  const project = path.join(dir, 'proj');
  fs.mkdirSync(tools);
  fs.mkdirSync(project);
  // Stands in for Claude Code: resuming works only for conversations that were used.
  fs.writeFileSync(path.join(tools, 'claude'), `#!/bin/sh
[ "$1" = --safe-mode ] && cat "${dir}/claude-usage" && exit
echo "args: $1 $2"
if [ "$1" = --resume ] && [ ! -f "${dir}/$2" ]; then echo none; exit 1; fi
while read -r line; do
  : > "${dir}/$2"
  printf '\\033[2J\\033[H'
  case "$line" in
    work) printf '\\033]0;\\342\\240\\202 busy\\007' ;;
    ask) printf '\\033]0;x\\007 enter to confirm - esc to cancel\\n' ;;
    idle) printf '\\033]0;\\342\\234\\263 ready\\007' ;;
    later) printf '\\033]0;\\342\\240\\202 busy\\007'; sleep 2; printf '\\033]0;\\342\\234\\263 ready\\007' ;;
    askl) printf '\\033]0;\\342\\240\\202 busy\\007'; sleep 2; printf '\\033]0;x\\007 enter to confirm - esc to cancel\\n' ;;
    fail) echo broken; exit 9 ;;
    switch*) mkdir -p "$HOME/.claude/sessions"; : > "${dir}/\${line#* }"
      echo "{\\"pid\\":$$,\\"sessionId\\":\\"\${line#* }\\",\\"startedAt\\":$(date +%s)000}" > "$HOME/.claude/sessions/$$.json"; echo switched ;;
  esac
done
`, { mode: 0o755 });
  fs.writeFileSync(path.join(tools, 'agy'), `#!/bin/sh
echo run >> "${dir}/agy-runs"
[ -f "${dir}/agy-usage" ] && cat "${dir}/agy-usage"
`, { mode: 0o755 });
  // Stands in for macOS's sound player and notes what it was asked to play.
  const sounds = path.join(dir, 'sounds');
  fs.writeFileSync(path.join(tools, 'afplay'), `#!/bin/sh\necho "$1" >> "${sounds}"\n`, { mode: 0o755 });
  const env = {
    ...process.env, SHELL: '/bin/sh', ENV: '', PS1: '$ ', PATH: `${tools}:${process.env.PATH}`, HOME: dir, KITTY_WINDOW_ID: '1', SHELL_SESSIONS_DISABLE: '1', CLAUDE_CONFIG_DIR: '', COPILOT_HOME: '', KITTMUX_STATE_DIR: path.join(dir, 'state'),
  };
  const open = (...args) => {
    const s = new Session({ file: process.execPath, args: [program, ...args], cwd: project, cols: 120, rows: 30, env });
    opened.push(s);
    let bells = 0;
    s.term.onBell(() => { bells++; });
    s.notes = [];
    s.term.parser.registerOscHandler(99, (data) => s.notes.push(data) > 0);
    // How many alerts were heard, and on macOS, the last one.
    s.heard = () => {
      if (process.platform !== 'darwin') return [bells, null];
      const played = fs.existsSync(sounds) ? fs.readFileSync(sounds, 'utf8').trim().split('\n') : [];
      return [played.length, path.basename(played.at(-1) ?? '', '.aiff') || null];
    };
    s.saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'state', 'state.json'), 'utf8'));
    s.sees = async (pattern, patience = 15_000) => {
      for (const end = Date.now() + patience; Date.now() < end; await sleep(30)) if (pattern.test(s.screen())) return;
      assert.fail(`Never saw ${pattern} in:\n${s.screen()}`);
    };
    // Waits for the alerts heard to be these. Sounds are played by another program, which can be slow to start.
    s.hears = async (expected) => {
      for (const end = Date.now() + 15_000; Date.now() < end; await sleep(30)) {
        if (JSON.stringify(s.heard()) === JSON.stringify(expected)) return;
      }
      assert.deepEqual(s.heard(), expected);
    };
    s.keys = async (...keys) => {
      for (const k of keys) {
        s.write(k);
        await sleep(60);
      }
    };
    // Finds text on screen and returns the mouse position of its first character.
    s.at = (text) => {
      const lines = s.screen().split('\n');
      const y = lines.findIndex((l) => l.includes(text));
      assert.ok(y >= 0, `No "${text}" in:\n${s.screen()}`);
      return [lines[y].indexOf(text) + 1, y + 1];
    };
    // Moves down a list until a row is the chosen one.
    s.choose = async (label) => {
      for (let i = 0; i < 40 && !s.screen().includes(`❯ ${label}`); i++) await s.keys('j');
      assert.ok(s.screen().includes(`❯ ${label}`), `${label} isn't in the list`);
    };
    s.mouse = (code, [x, y], up = false) => s.keys(`\x1b[<${code};${x};${y}${up ? 'm' : 'M'}`);
    s.click = async (where) => {
      for (const end = Date.now() + 5000; typeof where === 'string' && !s.screen().includes(where) && Date.now() < end;) await sleep(30);
      const at = typeof where === 'string' ? s.at(where) : where;
      await s.mouse(0, at);
      await s.mouse(0, at, true);
    };
    s.drag = async (from, to, mods = 0) => {
      await s.mouse(mods, from);
      await s.mouse(32 + mods, to);
      await s.mouse(mods, to, true);
    };
    s.on('clipboard', (data) => { s.clipboard = Buffer.from(data.split(';')[1], 'base64').toString(); });
    s.quits = async () => {
      await s.keys('\x02', 'q');
      assert.equal(await Promise.race([s.exited, sleep(8000, 'timeout')]), 0);
    };
    return s;
  };
  return { dir, open };
}
