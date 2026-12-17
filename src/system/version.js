import fs from 'node:fs';
import path from 'node:path';

/** The version that's running. It's read once, so it stays the same when the files change. */
export const version = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'package.json'), 'utf8')).version;
