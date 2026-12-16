import { findAgent } from './agents/index.js';
import { App } from './app/app.js';
import { doctor, probeKeys } from './app/doctor.js';
import { HELP } from './app/help.js';
import { Store } from './app/state.js';
import { RESTART } from './app/update.js';
import { Settings } from './system/settings.js';
import { setToolPaths } from './system/tools.js';

/** Runs kittmux, and returns what it exits with. `RESTART` asks to be run again. */
export async function main(args) {
  if (args[0] === 'doctor') {
    return args.includes('--keys') ? probeKeys() : doctor();
  }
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
