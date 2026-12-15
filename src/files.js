import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const isFolder = (folder) => fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() === true;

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
    let directory = entry.isDirectory();
    if (entry.isSymbolicLink()) {
      try {
        directory = isFolder(path.join(folder, entry.name));
      } catch { /* A link that leads nowhere is listed as a file. */ }
    }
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
  const inHome = folder === home || folder.startsWith(home.endsWith(p.sep) ? home : home + p.sep);
  const text = inHome ? `~${folder.slice(home.length)}` : folder;
  return text.endsWith(p.sep) ? text : text + p.sep;
}

/** Splits typed text into [the folder part, the start of a name inside it]. */
export function splitTyped(text, p = path) {
  if (/^(~|(.*[\\/])?\.\.?)$/.test(text) && (p.sep === '\\' || !text.includes('\\'))) return [text + p.sep, ''];
  const cut = Math.max(text.lastIndexOf('/'), p.sep === '\\' ? text.lastIndexOf('\\') : -1) + 1;
  return [text.slice(0, cut), text.slice(cut)];
}

/** Completes the last part of a folder path as far as it's unambiguous. `names` are the folders there. */
export function completeName(typed, names, ignoreCase = path.sep === '\\' || process.platform === 'darwin') {
  const same = ignoreCase ? (n) => n.toLowerCase().startsWith(typed.toLowerCase()) : (n) => n.startsWith(typed);
  const found = names.filter((n) => same(n) && (typed.startsWith('.') || !n.startsWith('.')));
  if (!found.length) return { text: typed, complete: false };
  let common = found[0];
  for (const n of found) while (!n.startsWith(common)) common = common.slice(0, -1);
  return { text: common.length < typed.length ? typed : common, complete: found.length === 1 };
}
