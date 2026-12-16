import os from 'node:os';
import path from 'node:path';

export const isWindows = process.platform === 'win32';

/** Folder that holds state.json. */
export function stateDir({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (env.KITTMUX_STATE_DIR) return path.resolve(env.KITTMUX_STATE_DIR);
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA || path.win32.join(home, 'AppData', 'Local');
    return path.win32.join(base, 'kittmux');
  }
  // The XDG spec says relative values must be ignored.
  const xdg = platform === 'linux' && env.XDG_STATE_HOME?.startsWith('/') ? env.XDG_STATE_HOME : null;
  return path.posix.join(xdg ?? path.posix.join(home, '.local', 'state'), 'kittmux');
}

/** Candidate shells, best first, as { name, args }. */
export function shellCandidates({ platform = process.platform, env = process.env } = {}) {
  if (platform === 'win32') {
    return [
      { name: 'pwsh', args: ['-NoLogo'] },
      { name: 'powershell', args: ['-NoLogo'] },
      { name: 'cmd', args: [] },
    ];
  }
  const args = platform === 'darwin' ? ['-l'] : [];
  const fallback = platform === 'darwin' ? '/bin/zsh' : '/bin/bash';
  return [...new Set([env.SHELL, fallback, '/bin/sh'].filter(Boolean))].map((name) => ({ name, args }));
}

function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false; // Already gone.
  }
}

/**
 * Ends a pane's process and its children. Resolves once the process has exited,
 * or after the grace periods run out.
 */
export async function terminate(pty, exited, graceMs = 1500) {
  const wait = (ms) => {
    let timer;
    const timeout = new Promise((resolve) => { timer = setTimeout(resolve, ms, false); });
    return Promise.race([exited.then(() => true), timeout]).finally(() => clearTimeout(timer));
  };
  if (isWindows) {
    // Closing the ConPTY ends everything attached to it.
    try { pty.kill(); } catch { /* Already gone. */ }
    return wait(graceMs * 2);
  }
  // The PTY child is a session leader, so its pid is also its process group id.
  signalGroup(pty.pid, 'SIGHUP');
  const ended = await wait(graceMs);
  signalGroup(pty.pid, 'SIGKILL'); // Also catches children that ignored SIGHUP.
  return ended || wait(graceMs);
}
