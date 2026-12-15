import test from 'node:test';
import assert from 'node:assert/strict';
import { SettingsDialog } from '../src/dialogs.js';
import { Grid } from '../src/render.js';
import { Settings } from '../src/settings.js';
import { createTheme } from '../src/theme.js';

const draw = (cols, rows, prepare = () => {}) => {
  const settings = new Settings({ dir: '/nowhere', write() {} });
  const dialog = new SettingsDialog(settings, { onChange() {}, onKeys() {} });
  prepare(settings, dialog);
  const grid = new Grid(cols, rows);
  dialog.draw(grid, createTheme('terminal').dialog);
  return Array.from({ length: rows }, (_, y) => grid.chars.slice(y * cols, (y + 1) * cols).join(''));
};
const key = (raw) => ({ type: 'key', raw });

test('settings stay readable in a narrow window', () => {
  const rows = draw(40, 30);
  assert.ok(rows.some((r) => /Bell when a session .*… ‹ On ›/.test(r)), rows.join('\n'));
  for (const r of draw(22, 30, (s) => s.set('theme', 'catppuccin-mocha')).filter((l) => l.includes('‹'))) {
    assert.match(r, /^│.*│$/);
  }
});

test('the selected setting is visible even in a tiny window', () => {
  for (let h = 3; h < 24; h++) {
    const rows = draw(60, h, (s, d) => { for (let i = 0; i < 7; i++) d.input(key('j')); });
    assert.ok(rows.some((r) => r.includes('❯ Theme')), `${h} rows:\n${rows.join('\n')}`);
  }
});
