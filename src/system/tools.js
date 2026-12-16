import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findExecutable, getEnv, toSpawn } from './launch.js';

let chosen = {}; // command -> the file set in Settings

/** Says where the user keeps some tools, as { command: file }. */
export function setToolPaths(paths) {
  chosen = paths;
}

/** Folders where installers put these tools, which aren't always on PATH. */
export function usualFolders(command, { platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const own = [p.join(home, '.local', 'bin')];
  if (command === 'claude') own.push(p.join(home, '.claude', 'local'));
  if (platform !== 'win32') {
    return [...own, '/opt/homebrew/bin', '/usr/local/bin', '/home/linuxbrew/.linuxbrew/bin', p.join(home, '.npm-global', 'bin'), p.join(home, '.bun', 'bin')];
  }
  const local = getEnv(env, 'LOCALAPPDATA') || p.join(home, 'AppData', 'Local');
  const roaming = getEnv(env, 'APPDATA') || p.join(home, 'AppData', 'Roaming');
  if (command === 'agy') own.push(p.join(local, 'agy', 'bin'));
  return [...own, p.join(roaming, 'npm'), p.join(local, 'Microsoft', 'WinGet', 'Links'), p.join(home, '.bun', 'bin')];
}

/**
 * Finds an AI tool. Returns { file, from }, or null. `from` is 'settings', 'PATH' or 'folder'.
 * A file set in Settings that has gone is skipped, so a tool that moved still opens.
 */
export function locateTool(command, options = {}) {
  const set = chosen[command] && findExecutable(chosen[command], options);
  if (set) return { file: set, from: 'settings' };
  const onPath = findExecutable(command, options);
  if (onPath) return { file: onPath, from: 'PATH' };
  const p = (options.platform ?? process.platform) === 'win32' ? path.win32 : path.posix;
  for (const folder of usualFolders(command, options)) {
    const file = findExecutable(p.join(folder, command), options);
    if (file) return { file, from: 'folder' };
  }
  return null;
}

/** What's needed to start a tool, as { path, file, args }, or null if it isn't found. */
export function resolveTool(command, args = [], options = {}) {
  const found = locateTool(command, options);
  return found && { path: found.file, ...toSpawn(found.file, args, options) };
}

/** The tool at a place the user gave, which can be the file or its folder. Returns a file or null. */
export function toolAt(place, command) {
  if (fs.statSync(place, { throwIfNoEntry: false })?.isDirectory()) place = path.join(place, command);
  return findExecutable(place);
}
