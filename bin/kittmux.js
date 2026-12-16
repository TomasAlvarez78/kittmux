#!/usr/bin/env node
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
    const { doctor, probeKeys } = await import('../src/doctor.js');
    return args.includes('--keys') ? probeKeys() : doctor();
  }

  const { findAgent } = await import('../src/agents/index.js');
  const { App } = await import('../src/app.js');
  const { Settings } = await import('../src/settings.js');
  const { Store } = await import('../src/state.js');
  const { setToolPaths } = await import('../src/tools.js');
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
    await new App({ store, settings }).run(options);
  } finally {
    store.unlock();
  }
  return 0;
}

try {
  process.exit(await main(process.argv.slice(2)));
} catch (error) {
  console.error(`kittmux: ${error.message}`);
  process.exit(1);
}
