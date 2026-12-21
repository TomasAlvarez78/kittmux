import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SETTINGS, Settings } from '../../src/system/settings.js';
import { Store } from '../../src/app/state.js';
import { createTheme } from '../../src/ui/theme.js';
import { tempDir } from '../helpers/temp.js';

const make = () => {
  const store = new Store(tempDir());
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

test('the style is Plain unless Fancy is chosen', () => {
  const settings = make();
  assert.equal(settings.get('style'), 'plain');
  settings.step('style', 1);
  assert.equal(settings.get('style'), 'fancy');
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
      const styles = (v) => (typeof v === 'string' ? [v] : Object.values(v).flatMap(styles));
      for (const area of Object.values(t)) for (const s of styles(area)) assert.match(s, /^[\d;]*$/);
    }
  }
});

test('the Fancy colours stand out from the background, in every area of every theme', () => {
  // How bright a colour looks, and how far apart two are, as in the web's accessibility guidelines.
  const light = (r, g, b) => {
    const c = [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  for (const [theme] of SETTINGS.theme.options.filter(([name]) => name !== 'terminal')) {
    const t = createTheme(theme);
    for (const name of ['main', 'sidebar', 'dialog']) {
      for (const [part, style] of Object.entries({ ...t[name].sections, ...t[name].tabs, ...t[name].tools, ...t[name].files })) {
        const [, fr, fg, fb, br, bg, bb] = /38;2;(\d+);(\d+);(\d+);48;2;(\d+);(\d+);(\d+)/.exec(style).map(Number);
        const [hi, lo] = [light(fr, fg, fb), light(br, bg, bb)].sort((a, b) => b - a);
        // They colour borders, titles and icons, which need 3:1. The themes' own red is just above that in Nord.
        assert.ok((hi + 0.05) / (lo + 0.05) >= 3, `${theme} ${name} ${part}`);
      }
    }
  }
});
