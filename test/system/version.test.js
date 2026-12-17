import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..', '..');

test('--version and -v show the version, without opening the window', () => {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  for (const flag of ['--version', '-v']) {
    const shown = execFileSync(process.execPath, [path.join(root, 'bin', 'kittmux.js'), flag], { encoding: 'utf8' });
    assert.equal(shown, `kittmux ${version}\n`);
  }
});
