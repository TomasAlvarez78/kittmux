#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HELP } from '../src/app/help.js';

async function run(args) {
  if (Number(process.versions.node.split('.')[0]) < 24) {
    throw new Error(`kittmux needs Node 24 or newer; this is ${process.version}`);
  }
  if (args.includes('--help') || args.includes('-h')) {
    console.log(HELP);
    return 0;
  }
  if (args.includes('--version') || args.includes('-v')) {
    const { version } = await import('../src/system/version.js');
    console.log(`kittmux ${version}`);
    return 0;
  }
  // Everything else is loaded from here, after checking the version of Node.
  const { main } = await import('../src/main.js');
  return main(args);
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
  const code = await run(process.argv.slice(2));
  // One that was itself started again leaves it to the first one.
  const isFirst = process.env[PARENT] !== `${process.ppid}`;
  process.exit(code === RESTART_CODE && isFirst ? await startAgain() : code);
} catch (error) {
  console.error(`kittmux: ${error.message}`);
  process.exit(1);
}
