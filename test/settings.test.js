import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SETTINGS, Settings } from '../src/settings.js';
import { Store } from '../src/state.js';
import { createTheme } from '../src/theme.js';

const make = () => {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'kittmux-test-')));
  store.lock();
  return new Settings(store);
};

test('saves changes and loads them again', () => {
  const a = make();
  assert.equal(a.load(), '');
  a.set('wheelLines', 5);
  a.step('theme', 1);
  const b = new Settings(a.store);
  b.load();
  assert.equal(b.get('wheelLines'), 5);
  assert.equal(b.label('theme'), 'Catppuccin Mocha');
  assert.equal(b.get('mouse'), true);
});

test('invalid values and files fall back to the defaults', () => {
  const s = make();
  fs.writeFileSync(s.file, JSON.stringify({ wheelLines: 999, theme: 'nope', prefix: 'x', mouse: 'yes', sidebarWidth: 30 }));
  assert.equal(s.load(), '');
  assert.deepEqual(
    [s.get('wheelLines'), s.get('theme'), s.get('prefix'), s.get('mouse'), s.get('sidebarWidth')],
    [3, 'terminal', '\x02', true, 30],
  );
  fs.writeFileSync(s.file, '{');
  assert.match(new Settings(s.store).load(), /defaults are in use/);
  fs.writeFileSync(s.file, 'null');
  assert.equal(new Settings(s.store).load(), '');
});

test('numbers stop at their limits and choices wrap around', () => {
  const s = make();
  for (let i = 0; i < 20; i++) s.step('wheelLines', 1);
  assert.equal(s.get('wheelLines'), 10);
  s.step('theme', -1);
  assert.equal(s.label('theme'), 'Nord');
});

test('every theme and accent defines the same styles', () => {
  const shape = (t) => Object.entries(t).map(([area, styles]) => [area, Object.keys(styles)]);
  const expected = shape(createTheme('terminal'));
  for (const [theme] of SETTINGS.theme.options) {
    for (const [accent] of SETTINGS.accent.options) {
      const t = createTheme(theme, accent);
      assert.deepEqual(shape(t), expected);
      for (const area of Object.values(t)) for (const s of Object.values(area).flat()) assert.match(s, /^[\d;]*$/);
    }
  }
});
