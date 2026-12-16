import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { afterEach } from 'node:test';
import { Settings } from '../../src/system/settings.js';
import { locateTool, resolveTool, setToolPaths, toolAt } from '../../src/system/tools.js';
import { tempDir } from '../helpers/temp.js';

afterEach(() => setToolPaths({}));

const win = (...files) => ({
  platform: 'win32', home: 'C:\\Users\\m', exists: (f) => files.includes(f),
  env: { Path: 'C:\\bin', LocalAppData: 'C:\\Users\\m\\AppData\\Local', AppData: 'C:\\Users\\m\\AppData\\Roaming' },
});

test('Windows: Claude is found where its installer puts it, outside PATH', () => {
  const claude = 'C:\\Users\\m\\.local\\bin\\claude.exe';
  assert.deepEqual(locateTool('claude', win(claude)), { file: claude, from: 'folder' });
  assert.deepEqual(resolveTool('claude', ['-p'], win(claude)), { path: claude, file: claude, args: ['-p'] });
  const npm = 'C:\\Users\\m\\AppData\\Roaming\\npm\\codex.cmd';
  assert.equal(locateTool('codex', win(npm)).file, npm);
  assert.equal(locateTool('codex', win('C:\\Users\\m\\AppData\\Roaming\\npm\\codex')), null);
  assert.equal(locateTool('agy', win('C:\\Users\\m\\AppData\\Local\\agy\\bin\\agy.exe')).from, 'folder');
});

test('Settings comes first, then PATH, then the usual folders', () => {
  const [set, onPath, usual] = ['D:\\x\\claude.exe', 'C:\\bin\\claude.exe', 'C:\\Users\\m\\.local\\bin\\claude.exe'];
  setToolPaths({ claude: set });
  assert.deepEqual(locateTool('claude', win(set, onPath, usual)), { file: set, from: 'settings' });
  assert.deepEqual(locateTool('claude', win(onPath, usual)), { file: onPath, from: 'PATH' }); // It moved.
  assert.equal(locateTool('claude', win()), null);
});

test('a place can be the file or its folder', () => {
  const dir = tempDir();
  const file = path.join(dir, process.platform === 'win32' ? 'claude.exe' : 'claude');
  assert.equal(toolAt(dir, 'claude'), null);
  fs.writeFileSync(file, '', { mode: 0o755 });
  assert.equal(toolAt(dir, 'claude'), file);
  assert.equal(toolAt(file, 'claude'), file);
  assert.equal(toolAt(path.join(dir, 'gone'), 'claude'), null);
});

test('only full paths are accepted in Settings', () => {
  const settings = new Settings({ dir: tempDir(), write() {} });
  const full = path.resolve('claude');
  settings.set('claudePath', 'claude');
  settings.set('claudePath', `${full}\n`);
  settings.set('claudePath', 5);
  assert.deepEqual(settings.toolPaths(), {});
  settings.set('claudePath', full);
  assert.deepEqual(settings.toolPaths(), { claude: full });
  settings.set('claudePath', '');
  assert.deepEqual(settings.toolPaths(), {});
});
