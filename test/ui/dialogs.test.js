import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SettingsDialog, drawKeyMenu } from '../../src/ui/dialogs/index.js';
import { Grid } from '../../src/ui/render.js';
import { Settings } from '../../src/system/settings.js';
import { ago, drawSidebar, waitingSessions } from '../../src/ui/sidebar/index.js';
import { createTheme } from '../../src/ui/theme.js';

import { Workspace } from '../../src/app/workspace.js';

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

test('settings show the version on the bottom edge, when it fits', () => {
  const { version } = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  for (const [cols, rows] of [[80, 40], [80, 10], [30, 5]]) {
    const edge = draw(cols, rows).find((r) => r.includes('╰'));
    assert.ok(edge.trim().endsWith(` kittmux ${version} ─╯`), edge);
  }
  assert.match(draw(14, 10).at(-1), /^╰─+╯$/);
});

test('Settings open the Fancy colours in a submenu of their own', () => {
  const settings = new Settings({ dir: '/nowhere', write() {} });
  const calls = [];
  const lines = (dialog, cols, rows) => {
    const grid = new Grid(cols, rows);
    dialog.draw(grid, createTheme('terminal').dialog);
    return Array.from({ length: rows }, (_, y) => grid.chars.slice(y * cols, (y + 1) * cols).join(''));
  };
  // Settings have a row for the submenu under Style, and none of its settings.
  const main = new SettingsDialog(settings, { onChange() {}, onKeys() {}, onColours: () => calls.push('colours') });
  const labels = main.rows.map((r) => r.label);
  assert.equal(labels[labels.indexOf('Style') + 1], 'Fancy colours');
  assert.ok(!main.rows.some((r) => r.key?.startsWith('colour')));
  while (main.rows[main.index].label !== 'Fancy colours') main.input(key('j'));
  assert.ok(lines(main, 60, 40).some((r) => /❯ Fancy colours +› │/.test(r)));
  main.input(key('\r'));
  assert.deepEqual(calls, ['colours']);
  // Coming back opens Settings on that row.
  const back = new SettingsDialog(settings, { key: 'fancyColours', onChange() {}, onKeys() {} });
  assert.equal(back.rows[back.index].label, 'Fancy colours');
  // The submenu: only the parts, starting on the first, under its own title.
  const sub = new SettingsDialog(settings, { section: 'Fancy colours', onChange: (k) => calls.push(k), onBack: () => calls.push('back') });
  assert.deepEqual(sub.rows.map((r) => r.label), ['Workspaces', 'Sessions', 'History', 'Keys', 'Files', 'Plan', 'Prompts', 'Agents', 'Usage', 'Selected session']);
  const drawn = lines(sub, 60, 20).join('\n');
  assert.match(drawn, /─ Fancy colours ─/);
  assert.match(drawn, /❯ Workspaces +‹ From the style ›/);
  assert.doesNotMatch(drawn, /Waiting|Done|See all keys|Theme/);
  assert.match(drawn, /Esc to go back/);
  sub.input(key('l'));
  assert.equal(settings.get('colourWorkspaces'), 'blue');
  assert.deepEqual(calls.slice(1), ['colourWorkspaces']);
  // Esc goes back instead of closing.
  assert.equal(sub.input(key('\x1b')), false);
  assert.equal(calls.at(-1), 'back');
  // Ctrl+C closes it, as it does every dialog.
  assert.equal(sub.input(key('\x03')), true);
  for (const r of lines(sub, 22, 20).filter((l) => l.includes('‹'))) assert.match(r, /^│.*│$/);
});

test('the selected setting is visible even in a tiny window', () => {
  for (let h = 3; h < 24; h++) {
    const rows = draw(60, h, (s, d) => { while (d.rows[d.index].key !== 'theme') d.input(key('j')); });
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

test('the Fancy sidebar keeps every box whole, and the active session in view, at any size', () => {
  const now = 1_000_000 * 60_000;
  const make = (id, sessions) => {
    const ws = new Workspace({ id, name: `Work ${id}`, cwd: '/' });
    sessions.forEach(([agent, status], i) => {
      const pane = ws.add({ agent, cwd: `/folder${i + 1}` }, i ? { id: i, dir: 'col' } : null);
      Object.assign(pane, { status, statusSince: now - (i + 1) * 60_000 });
    });
    ws.focused = ws.order.at(-1) ?? null;
    return ws;
  };
  const kinds = [['claude', 'waiting'], ['agy', 'done'], ['codex', 'idle'], [null, 'shell']];
  const theme = createTheme('catppuccin-mocha').sidebar;
  let boxed = 0;
  for (const [count, n] of [[1, 1], [3, 4], [6, 9]]) {
    const workspaces = Array.from({ length: count }, (_, i) => make(i + 1, Array.from({ length: n }, (__, j) => kinds[j % 4])));
    const active = workspaces.at(-1);
    for (const width of [20, 22, 23, 25, 28, 32, 40]) {
      for (let height = 8; height < 60; height++) {
        const grid = new Grid(width, height);
        drawSidebar(grid, {
          workspaces, active, width, height, theme, fancy: true, now, waiting: waitingSessions(workspaces), reminder: 'Ctrl+B',
        });
        const rows = Array.from({ length: height }, (_, y) => grid.chars.slice(y * width, (y + 1) * width).join(''));
        const text = rows.join('\n');
        const where = `${count}×${n}, ${width}×${height}:\n${text}`;
        assert.match(text, new RegExp(`▎Work ${count}`), where);
        assert.match(text, new RegExp(`▎${n} +. `), where);
        // Each box that opens closes before the next one, in the same columns.
        let open = null;
        rows.forEach((row, y) => {
          if (row.startsWith('╭')) {
            assert.equal(open, null, `${where}\nrow ${y} opens a box inside another`);
            open = row.indexOf('╮');
          } else if (row.startsWith('╰')) {
            assert.equal(row.indexOf('╯'), open, `${where}\nrow ${y}`);
            open = null;
          } else if (open !== null) assert.equal(row[open], '│', `${where}\nrow ${y}`);
        });
        assert.equal(open, null, `${where}\na box isn't closed`);
        if (text.includes('╭─ WORKSPACES')) boxed++;
        // Every click lands inside the sidebar.
        for (const a of grid.areas) assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= width && a.y + a.h <= height, where);
      }
    }
  }
  assert.ok(boxed > 300, `only ${boxed} sizes had boxes`);
});

test('the Fancy sidebar puts sessions that wait apart from those that are done', () => {
  const ws = new Workspace({ id: 1, name: 'Main', cwd: '/' });
  for (const [i, status] of ['waiting', 'done', 'idle'].entries()) Object.assign(ws.add({ agent: 'claude', cwd: '/a' }, i ? { id: i, dir: 'col' } : null), { status, statusSince: 0 });
  ws.focused = 1;
  const grid = new Grid(25, 50);
  drawSidebar(grid, { workspaces: [ws], active: ws, width: 25, height: 50, theme: createTheme('nord').sidebar, fancy: true, waiting: waitingSessions([ws]), now: 0 });
  const text = Array.from({ length: 50 }, (_, y) => grid.chars.slice(y * 25, (y + 1) * 25).join('')).join('\n');
  assert.match(text, /WAITING 1 [^]*▲ Claude Code[^]*DONE 2 [^]*✓ Claude Code[^]*○ Claude Code/, text);
  const lines = text.split('\n');
  assert.equal(grid.hit(2, lines.findIndex((l, y) => y > lines.findIndex((m) => m.includes('WAITING')) && l.includes('▲ Claude'))).type, 'waiting');
});

const minute = 60_000;
const now = 1_000_000 * minute;
const session = (ws, agent, status, minutes) => {
  const order = ws.order.length;
  const pane = ws.add({ agent, cwd: '/a' }, order ? { id: order, dir: 'col' } : null);
  Object.assign(pane, { status, statusSince: now - minutes * minute });
  return pane;
};

test('waiting sessions are ordered by need, then by time', () => {
  const a = new Workspace({ id: 1, name: 'A', cwd: '/' });
  const b = new Workspace({ id: 2, name: 'B', cwd: '/' });
  session(a, 'claude', 'idle', 500);
  session(a, 'claude', 'working', 9);
  session(a, null, 'shell', 900);
  session(b, 'agy', 'done', 3);
  session(b, 'copilot', 'waiting', 2);
  session(b, 'claude', 'waiting', 12);
  session(b, 'claude', 'unknown', 99);
  assert.deepEqual(waitingSessions([a, b]).map(({ pane }) => `${pane.status} ${ago(pane.statusSince, now)}`), ['waiting 12m', 'waiting 2m', 'done 3m', 'idle 8h']);
  assert.deepEqual([0.9, 59, 60, 47 * 60, 72 * 60, -5].map((m) => ago(now - m * minute, now)), ['now', '59m', '1h', '47h', '3d', 'now']);
});

test('looking at finished work keeps the time it stopped', () => {
  const pane = session(new Workspace({ id: 1, name: 'A', cwd: '/' }), 'claude', 'done', 10);
  pane.focus(true);
  assert.deepEqual([pane.status, ago(pane.statusSince, now)], ['idle', '10m']);
});

test('the bottom blocks never push out workspaces or sessions', () => {
  const t = createTheme('terminal').sidebar;
  const workspaces = [1, 2, 3].map((id) => new Workspace({ id, name: `Work ${id}`, cwd: '/' }));
  for (const ws of workspaces) for (const [i, status] of ['idle', 'waiting'].entries()) session(ws, 'claude', status, i + 1);
  const waiting = waitingSessions(workspaces);
  const sizes = new Set();
  for (let width = 20; width <= 40; width++) {
    for (let height = 5; height < 50; height++) {
      const render = (extra) => {
        const grid = new Grid(width, height);
        drawSidebar(grid, { workspaces, active: workspaces[0], width, height, theme: t, now, ...extra });
        return Array.from({ length: height }, (_, y) => grid.chars.slice(y * width, (y + 1) * width).join(''));
      };
      const plain = render({});
      const rows = render({ waiting, reminder: 'Ctrl+Space' });
      const used = plain.findLastIndex((r) => r.slice(0, -1).trim()) + 1;
      assert.deepEqual(rows.slice(0, used), plain.slice(0, used), `${width}x${height}`);
      for (const r of rows) assert.equal(r.at(-1), '│');
      const text = rows.join('\n');
      const reminder = /Ctrl\+Space/.test(text);
      const listed = text.match(/\d+m *│/g)?.length ?? 0;
      const more = Number(/(\d+) more/.exec(text)?.[1] ?? 0);
      if (/WAITING/.test(text)) assert.equal(listed + more, 6, text);
      if (reminder) assert.equal(listed, 6, text);
      if (reminder) assert.match(text, /m *│\n[^\n]*\n ─+ +│\n╭/, text);
      sizes.add(`${reminder} ${listed}`);
    }
  }
  assert.deepEqual([...sizes].sort(), ['false 0', 'false 1', 'false 2', 'false 3', 'false 4', 'false 6', 'true 6']);
  const grid = new Grid(30, 45);
  drawSidebar(grid, { workspaces, active: workspaces[0], width: 30, height: 45, theme: t, now, waiting, reminder: 'Ctrl+B' });
  if (process.env.SHOW) console.log(Array.from({ length: 45 }, (_, y) => grid.chars.slice(y * 30, (y + 1) * 30).join('')).join('\n'));
});

test('the key menu stays inside any window', () => {
  const t = createTheme('terminal').dialog;
  for (let w = 1; w < 90; w++) {
    for (let h = 1; h < 30; h++) {
      const grid = new Grid(w, h);
      drawKeyMenu(grid, t, 'Ctrl+Space');
      for (const { x, y, w: aw, h: ah } of grid.areas) assert.ok(x >= 0 && y >= 0 && x + aw <= w && y + ah <= h - 1, `${w}x${h}`);
      const text = grid.chars.join('');
      if (text.trim()) assert.match(text, /^ *╭.*c {4}n?/);
    }
  }
});
