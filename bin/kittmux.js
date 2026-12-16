#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HELP = `kittmux: run several AI coding sessions in one terminal

Usage:
  kittmux                 Reopen your saved sessions
  kittmux <tool>          The same, plus a new session in this folder
                          (claude, copilot, codex, agy or shell)
  kittmux --fresh         Start empty instead of reopening saved sessions
  kittmux doctor          Check that kittmux works on this computer
  kittmux doctor --keys   Show what each key press and click sends

Inside kittmux, press Ctrl+B then ? for the keys.`;

async function main(args) {
  if (Number(process.versions.node.split('.')[0]) < 24) {
    throw new Error(`kittmux needs Node 24 or newer; this is ${process.version}`);
  }
  if (args.includes('--help') || args.includes('-h')) {
    console.log(HELP);
    return 0;
  }
  if (args[0] === 'doctor') {
    const { doctor, probeKeys } = await import('../src/app/doctor.js');
    return args.includes('--keys') ? probeKeys() : doctor();
  }

  const { findAgent } = await import('../src/agents/index.js');
  const { App } = await import('../src/app/app.js');
  const { Settings } = await import('../src/system/settings.js');
  const { Store } = await import('../src/app/state.js');
  const { setToolPaths } = await import('../src/system/tools.js');
  const { RESTART } = await import('../src/app/update.js');
  const fresh = args.includes('--fresh');
  const [open = null, ...extra] = args.filter((a) => a !== '--fresh');
  if (extra.length || (open && open !== 'shell' && !findAgent(open))) {
    throw new Error(`Unknown command: ${args.join(' ')}\n\n${HELP}`);
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('kittmux needs an interactive terminal');

  // Node's own notices, such as one about its SQLite reader, would be printed over the screen.
  process.removeAllListeners('warning');
  const store = new Store();
  const other = store.lock();
  if (other && !fresh) {
    throw new Error(`already open in another window (process ${other}).\n`
      + 'Use "kittmux --fresh" for a separate window that won\'t be saved.');
  }
  try {
    const settings = new Settings(store);
    const options = { open, note: settings.load() };
    setToolPaths(settings.toolPaths());
    if (other) options.note = 'This window won\'t be saved, because another kittmux is open';
    else if (fresh) store.backup();
    else {
      const { state, problem, sidebarHidden } = store.load();
      if (sidebarHidden) settings.set('sidebar', false);
      options.state = state;
      if (problem) options.note = problem;
    }
    const app = new App({ store, settings });
    await app.run(options);
    if (app.restart) return RESTART;
  } finally {
    store.unlock();
  }
  return 0;
}

const RESTART_CODE = 75; // As in src/app/update.js, which may have just changed.
const PARENT = 'KITTMUX_PARENT';

/** Runs kittmux in this same terminal with the code there is now, as often as it asks for it. */
async function startAgain() {
  let child = null;
  let stopped = false;
  // This one ends when the other does. On Windows, closing the window tells both.
  for (const signal of ['SIGHUP', 'SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      stopped = true;
      if (process.platform !== 'win32') child?.kill(signal);
    });
  }
  for (;;) {
    child = spawn(process.execPath, [fileURLToPath(import.meta.url)], {
      stdio: 'inherit', env: { ...process.env, [PARENT]: `${process.pid}` },
    });
    const code = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('exit', (status) => resolve(status ?? 1));
    });
    if (code !== RESTART_CODE || stopped) return code === RESTART_CODE ? 0 : code;
  }
}

try {
  const code = await main(process.argv.slice(2));
  // One that was itself started again leaves it to the first one.
  const isFirst = process.env[PARENT] !== `${process.ppid}`;
  process.exit(code === RESTART_CODE && isFirst ? await startAgain() : code);
} catch (error) {
  console.error(`kittmux: ${error.message}`);
  process.exit(1);
}
