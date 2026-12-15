import test from 'node:test';
import assert from 'node:assert/strict';
import { SettingsDialog } from '../src/dialogs.js';
import { Grid } from '../src/render.js';
import { Settings } from '../src/settings.js';
import { drawSidebar } from '../src/sidebar.js';
import { createTheme } from '../src/theme.js';

import { Workspace } from '../src/workspace.js';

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
  assert.ok(rows.some((r) => /Sound when a session .*… ‹ On ›/.test(r)), rows.join('\n'));
  for (const r of draw(22, 30, (s) => s.set('theme', 'catppuccin-mocha')).filter((l) => l.includes('‹'))) {
    assert.match(r, /^│.*│$/);
  }
});

test('the selected setting is visible even in a tiny window', () => {
  for (let h = 3; h < 24; h++) {
    const rows = draw(60, h, (s, d) => { for (let i = 0; i < 9; i++) d.input(key('j')); });
    assert.ok(rows.some((r) => r.includes('❯ Theme')), `${h} rows:\n${rows.join('\n')}`);
  }
});

test('the sidebar keeps the active workspace and session in view at any size', () => {
  const make = (id, n) => {
    const ws = new Workspace({ id, name: `Work ${id}`, cwd: '/' });
    for (let i = 0; i < n; i++) ws.add({ agent: null, cwd: `/folder${i + 1}` }, i ? { id: i, dir: 'col' } : null);
    ws.focused = n;
    return ws;
  };
  const workspaces = Array.from({ length: 12 }, (_, i) => make(i + 1, 9));
  for (let height = 8; height < 60; height++) {
    const grid = new Grid(25, height);
    drawSidebar(grid, { workspaces, active: workspaces[10], width: 25, height, theme: createTheme('terminal').sidebar });
    const text = Array.from({ length: height }, (_, y) => grid.chars.slice(y * 25, (y + 1) * 25).join('')).join('\n');
    assert.match(text, /▎Work 11/, text);
    assert.match(text, /▎9 +\$ Shell/, text);
  }
});
