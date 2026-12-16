import fs from 'node:fs';
import path from 'node:path';
import { shellCandidates } from './platform.js';

function isRunnable(file, platform) {
  try {
    if (!fs.statSync(file).isFile()) return false;
    if (platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function getEnv(env, name) {
  // Windows variable names are case-insensitive, but a copied env object isn't.
  const key = Object.keys(env).find((k) => k.toUpperCase() === name);
  return key === undefined ? undefined : env[key];
}

/** Finds a command on PATH. Returns an absolute path or null. */
export function findExecutable(name, options = {}) {
  const { platform = process.platform, env = process.env, exists = (f) => isRunnable(f, platform) } = options;
  const windows = platform === 'win32';
  const p = windows ? path.win32 : path.posix;

  let suffixes = [''];
  if (windows) {
    const exts = (getEnv(env, 'PATHEXT') || '.COM;.EXE;.BAT;.CMD')
      .split(';').map((e) => e.trim().toLowerCase())
      // Only types we know how to start; PATHEXT also lists .JS, .VBS and others.
      .filter((e) => ['.com', '.exe', '.bat', '.cmd'].includes(e));
    // npm puts an extensionless sh script beside each .cmd shim, so a bare name never matches.
    suffixes = exts.includes(p.extname(name).toLowerCase()) ? [''] : exts;
  }

  if (p.isAbsolute(name)) {
    return suffixes.map((s) => name + s).find(exists) ?? null;
  }
  for (const raw of ((windows ? getEnv(env, 'PATH') : env.PATH) ?? '').split(p.delimiter)) {
    const dir = raw.replace(/^"|"$/g, '');
    // Skipping relative entries stops a file in the project folder being run by accident.
    if (!p.isAbsolute(dir)) continue;
    const hit = suffixes.map((s) => p.join(dir, name + s)).find(exists);
    if (hit) return hit;
  }
  return null;
}

/** Turns a resolved executable into what node-pty needs: { file, args }. */
export function toSpawn(file, args = [], { platform = process.platform, env = process.env } = {}) {
  if (platform !== 'win32' || !/\.(cmd|bat)$/i.test(file)) return { file, args };
  // cmd.exe re-parses its command line, so refuse anything it could interpret.
  for (const arg of args) {
    if (!/^[\w.:\\/=@+-]+$/.test(arg)) throw new Error(`Unsafe argument for a .cmd file: ${arg}`);
  }
  if (/["%\r\n]/.test(file)) throw new Error(`Unsupported characters in path: ${file}`);
  const cmd = getEnv(env, 'COMSPEC')
    || path.win32.join(getEnv(env, 'SYSTEMROOT') || 'C:\\Windows', 'System32', 'cmd.exe');
  // A string is passed to Windows verbatim; /s strips only the outer quotes.
  return { file: cmd, args: `/d /s /c "${[`"${file}"`, ...args].join(' ')}"` };
}

/** Resolves a command name to { path, file, args }, or null if it isn't installed. */
export function resolveCommand(name, args = [], options = {}) {
  const found = findExecutable(name, options);
  return found && { path: found, ...toSpawn(found, args, options) };
}

export function resolveShell(options = {}) {
  for (const { name, args } of shellCandidates(options)) {
    const command = resolveCommand(name, args, options);
    if (command) return command;
  }
  throw new Error('No usable shell found');
}
