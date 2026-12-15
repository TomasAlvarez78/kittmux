import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Like fs.statSync, but null for anything that can't be looked at. */
function stat(file) {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

export const isFolder = (folder) => stat(folder)?.isDirectory() === true;

/** Lists a folder as { folders, files, error }, sorted by name. Links count as what they point to. */
export function listFolder(folder) {
  const folders = [];
  const files = [];
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch (error) {
    return { folders, files, error: error.code === 'ENOENT' ? 'This folder doesn\'t exist' : 'This folder can\'t be read' };
  }
  for (const entry of entries) {
    const directory = entry.isSymbolicLink() ? isFolder(path.join(folder, entry.name)) : entry.isDirectory();
    (directory ? folders : files).push(entry.name);
  }
  return { folders: folders.sort(compare), files: files.sort(compare), error: '' };
}

export function resolveFolder(text, base, p = path) {
  const expanded = text.trim().replace(/^~(?=$|[\\/])/, () => os.homedir());
  return p.resolve(base, expanded || '.');
}

/** Writes a folder the way a person would type it, ready for a name to follow. */
export function showFolder(folder, p = path, home = os.homedir()) {
  const root = home.length > 1 && home.endsWith(p.sep) ? home.slice(0, -1) : home;
  const inHome = folder === root || folder.startsWith(root + p.sep);
  const text = inHome ? `~${folder.slice(root.length)}` : folder;
  return text.endsWith(p.sep) ? text : text + p.sep;
}

/** Splits typed text into [the folder part, the start of a name inside it]. */
export function splitTyped(text, p = path) {
  if (/^(~|(.*[\\/])?\.\.)$/.test(text) && (p.sep === '\\' || !text.includes('\\'))) return [text + p.sep, ''];
  const cut = Math.max(text.lastIndexOf('/'), p.sep === '\\' ? text.lastIndexOf('\\') : -1) + 1;
  return [text.slice(0, cut), text.slice(cut)];
}

/** Completes the last part of a folder path as far as it's unambiguous. `names` are the folders there. */
export function completeName(typed, names, ignoreCase = path.sep === '\\' || process.platform === 'darwin') {
  const same = ignoreCase ? (n) => n.toLowerCase().startsWith(typed.toLowerCase()) : (n) => n.startsWith(typed);
  const found = names.filter((n) => same(n) && (typed.startsWith('.') || !n.startsWith('.')));
  if (!found.length) return { text: typed, complete: false };
  const fold = ignoreCase ? (n) => n.toLowerCase() : (n) => n;
  let common = found[0];
  for (const n of found) while (!fold(n).startsWith(fold(common))) common = common.slice(0, -1);
  return { text: common.length < typed.length ? typed : common, complete: found.length === 1 };
}

const MAX_SIZE = 1024 * 1024;

/** Reads a text file as { text, error, stamp }. `stamp` changes when the file does. */
export function readText(file) {
  let stamp = '';
  try {
    const info = fs.statSync(file);
    stamp = `${info.mtimeMs} ${info.size}`;
    // Reading a device or a pipe could wait forever.
    if (!info.isFile()) return { text: '', error: 'This isn\'t a normal file', stamp };
    if (info.size > MAX_SIZE) return { text: '', error: `Too big to show (${(info.size / MAX_SIZE).toFixed(1)} MB; the limit is 1 MB)`, stamp };
    const data = fs.readFileSync(file);
    const utf16 = data[0] === 0xff && data[1] === 0xfe;
    if (!utf16 && data.subarray(0, 8192).includes(0)) return { text: '', error: 'This file isn\'t text', stamp };
    return { text: new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(data), error: '', stamp };
  } catch (error) {
    return { text: '', error: error.code === 'ENOENT' ? 'This file no longer exists' : 'This file can\'t be read', stamp };
  }
}

/** The stamp readText() would return now, or '' if the file is gone. */
export function stampOf(file) {
  const info = stat(file);
  return info ? `${info.mtimeMs} ${info.size}` : '';
}
