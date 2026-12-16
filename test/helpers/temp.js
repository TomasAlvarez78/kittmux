import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const made = [];
process.on('exit', () => {
  for (const dir of made) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch { /* Still in use. */ }
  }
});

/** A new folder that's deleted when the tests end. */
export function tempDir() {
  made.push(fs.mkdtempSync(path.join(os.tmpdir(), 'kittmux-test-')));
  return made.at(-1);
}
