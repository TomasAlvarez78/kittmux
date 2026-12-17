import os from 'node:os';
import { agents } from '../agents/index.js';
import { resolveShell, toSpawn } from '../system/launch.js';
import { InputParser } from '../terminal/input.js';
import { KEYS_OFF, KEYS_ON } from '../terminal/keys.js';
import { MOUSE_OFF, MOUSE_ON } from '../terminal/mouse.js';
import { isWindows, stateDir } from '../system/platform.js';
import { Session } from '../terminal/session.js';
import { Settings } from '../system/settings.js';
import { Store } from './state.js';
import { locateTool, setToolPaths } from '../system/tools.js';
import { version } from '../system/version.js';

const sleep = (ms, value) => new Promise((resolve) => { setTimeout(resolve, ms, value); });

/** Runs a command in a PTY until it exits. */
async function capture(command, ms = 30_000) {
  const session = new Session({ ...command, cols: 120, rows: 40 });
  const result = await Promise.race([session.exited, sleep(ms, 'timeout')]);
  const text = session.text();
  await session.close();
  return { code: result, text };
}

async function checkPty() {
  // Raw mode, as AI tools use: without it, Windows doesn't tell Node about a new size.
  const script = "process.stdin.setRawMode(true); console.log('size', process.stdout.columns);"
    + "process.stdout.write('\\x1b]0;kittmux-title\\x07');"
    + "process.stdout.on('resize', () => { console.log('resized', process.stdout.columns, '\\u2713'); process.exit(7); });"
    + "let typed = ''; process.stdin.on('data', (d) => { typed += d; if (typed.endsWith('\\r')) console.log('input', typed.trim()); }); setTimeout(() => {}, 20000)";
  const session = new Session({ file: process.execPath, args: ['-e', script], cols: 90, rows: 20 });
  const seen = async (pattern) => {
    for (let i = 0; i < 100; i++) {
      if (pattern.test(session.text())) return true;
      await sleep(100);
    }
    return false;
  };
  const out = [];
  out.push(['Opens a terminal', await seen(/size 90/)]);
  session.write('hello\r');
  out.push(['Sends input', await seen(/input hello/)]);
  out.push(['Reads window titles', session.title === 'kittmux-title']);
  session.resize(70, 20);
  out.push(['Resizes', await seen(/resized 70 \u2713/)]);
  out.push(['Reports exit codes', await Promise.race([session.exited, sleep(5000)]) === 7]);
  await session.close();

  const longRunning = new Session({ file: process.execPath, args: ['-e', 'setInterval(() => {}, 1000)'] });
  await sleep(500);
  await longRunning.close();
  let alive = true;
  try { process.kill(longRunning.pty.pid, 0); } catch { alive = false; }
  out.push(['Leaves nothing running after close', !alive]);
  return out;
}

export async function doctor() {
  let failed = false;
  const report = (status, label, detail = '') => {
    if (status === 'FAIL') failed = true;
    console.log(`  ${status.padEnd(4)}  ${label}${detail ? `: ${detail}` : ''}`);
  };

  console.log('System');
  report('info', 'kittmux', version);
  report('info', 'OS', `${process.platform} ${process.arch} ${os.release()}`);
  const [major, minor] = process.versions.node.split('.').map(Number);
  // Older versions translate console input on Windows and drop mouse reports and paste markers.
  if (isWindows && major === 24 && minor < 2) report('warn', 'Node', `${process.version}. The mouse needs 24.2 or newer on Windows`);
  else report('ok', 'Node', process.version);
  report('info', 'State folder', stateDir());
  try {
    report('ok', 'Shell', resolveShell().path);
  } catch (error) {
    report('FAIL', 'Shell', error.message);
  }

  console.log('\nTerminal support (node-pty)');
  try {
    for (const [label, ok] of await checkPty()) report(ok ? 'ok' : 'FAIL', label);
  } catch (error) {
    report('FAIL', 'Could not open a terminal', error.message);
    console.log('\nkittmux can\'t run here. If security software blocked node-pty, ask IT rather than working around it.');
    return 1;
  }

  console.log('\nAI tools');
  const settings = new Settings(new Store());
  settings.load();
  const paths = settings.toolPaths();
  setToolPaths(paths);
  for (const agent of agents) {
    try {
      const found = locateTool(agent.command);
      if (paths[agent.command] && found?.from !== 'settings') report('warn', agent.name, `not at the place set in Settings: ${paths[agent.command]}`);
      if (!found) {
        report('--', agent.name, 'not found on PATH or in the usual folders. If it\'s installed, set where it is in Settings');
        continue;
      }
      const v = await capture(toSpawn(found.file, ['--version']));
      if (v.code !== 0) {
        report('FAIL', agent.name, `${found.file} --version ended with ${v.code}`);
        continue;
      }
      report('ok', agent.name, `${v.text.trim().split('\n')[0]} (${found.file})`);
      if (found.from === 'settings') report('info', '  Found', 'where Settings says');
      if (found.from === 'folder') report('info', '  Not on PATH', `kittmux finds it anyway, but typing ${agent.command} in a terminal won't`);
      const help = await capture(toSpawn(found.file, agent.help));
      const missing = agent.expects.filter((flag) => !help.text.includes(flag));
      report(missing.length ? 'warn' : 'ok', '  Resume support', missing.length ? `${missing.join(', ')} not in its help` : agent.expects.join(', '));
    } catch (error) {
      report('FAIL', agent.name, error.message);
    }
  }
  console.log(failed ? '\nSome checks failed.' : '\nAll required checks passed. Next: kittmux doctor --keys');
  return failed ? 1 : 0;
}

/** Prints what each key press, paste and mouse action sends. */
export async function probeKeys() {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error('The key check needs an interactive terminal');
  stdout.write('Press each of these and copy the output. Press q to finish.\n'
    + '  Enter, Ctrl+Enter, Shift+Enter, Alt+Enter, Ctrl+B, Shift+Tab, Esc, Up, Ctrl+Left, then paste two lines of text.\n'
    + 'Then click here, and turn the wheel.\n\n'
    + `\x1b[?2004h${MOUSE_ON}${KEYS_ON}`); // Ask for pastes to be marked.
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  try {
    await new Promise((resolve) => {
      const parser = new InputParser((token) => {
        if (token.type !== 'mouse') return;
        const { kind, button, x, y } = token;
        stdout.write(`  mouse ${kind === 'wheel' ? `wheel ${button > 0 ? 'up' : 'down'}` : `button ${button} ${kind}`} at ${x + 1},${y + 1}\r\n`);
      });
      stdin.on('data', (data) => {
        parser.push(data);
        if (!data.startsWith('\x1b[<')) stdout.write(`  ${JSON.stringify(data)}\r\n`);
        if (data === 'q' || data === '\x03' || /^\x1b\[99[:\d]*;5u$/.test(data)) resolve();
      });
    });
  } finally {
    stdout.write(`${KEYS_OFF}\x1b[?2004l${MOUSE_OFF}`);
    stdin.setRawMode(false);
    stdin.pause();
  }
  return 0;
}
