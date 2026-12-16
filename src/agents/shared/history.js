import fs from 'node:fs';
import path from 'node:path';

export const CONVERSATION = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/*
 * Recent conversations of each tool, to resume them. Every reader returns
 * [{ id, title, cwd, time, busy }], newest first. They are read when the list is opened and
 * never saved. `busy` means it's open in some window right now.
 */

export const MAX = 50;

export const isFolder = (folder) => typeof folder === 'string' && path.isAbsolute(folder)
  && fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() === true;

/** Goes through files from the newest, until there are enough conversations. */
export function newest(files, read) {
  const dated = files.flatMap((file) => {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    return stat?.isFile() ? [{ file, time: stat.mtimeMs }] : [];
  }).sort((a, b) => b.time - a.time);
  const found = [];
  for (const { file, time } of dated) {
    if (found.length === MAX) break;
    try {
      const item = read(file);
      if (item && CONVERSATION.test(item.id) && item.title && isFolder(item.cwd)) found.push({ time, busy: false, ...item });
    } catch { /* Damaged, or just deleted. */ }
  }
  return found;
}
