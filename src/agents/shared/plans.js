import fs from 'node:fs';
import path from 'node:path';

/** The Markdown files in a folder whose name passes a test, newest first, as [{ file, changed }]. */
export function markdownIn(folder, test) {
  let names;
  try {
    names = fs.readdirSync(folder);
  } catch {
    return [];
  }
  return names.filter((n) => n.endsWith('.md') && test(n)).flatMap((n) => look(path.join(folder, n)))
    .sort((a, b) => b.changed - a.changed);
}

/** A file as a plan, if it has something in it: [{ file, changed }] or []. */
export function look(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size ? [{ file, changed: stat.mtimeMs }] : [];
  } catch {
    return [];
  }
}
