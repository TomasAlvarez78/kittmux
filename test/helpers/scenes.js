import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import xterm from '@xterm/headless';
import { Placement } from '../../src/app/placement.js';
import { Renderer } from '../../src/app/renderer.js';
import { Workspace } from '../../src/app/workspace.js';
import { Settings } from '../../src/system/settings.js';
import { Help, SettingsDialog } from '../../src/ui/dialogs/index.js';
import { Panel } from '../../src/ui/panel/index.js';

// Always the same path, so it looks the same on every computer. It holds only the to-do.
const PROJECT = '/tmp/kittmux-scenes';
const MINUTE = 60_000;

/** A window with three workspaces and sessions in every state, ready to draw. */
function setup({ cols, rows, settings: chosen = {}, panel: tab = null }) {
  fs.rmSync(PROJECT, { recursive: true, force: true });
  fs.mkdirSync(PROJECT);
  fs.writeFileSync(path.join(PROJECT, 'TODO.md'), '# To-do\n\n- [ ] colours\n- [x] boxes\n');
  const settings = new Settings({ dir: '/nowhere', write() {} });
  for (const [key, value] of Object.entries(chosen)) settings.set(key, value);
  const now = Date.now();
  const make = (id, name, sessions) => {
    const ws = new Workspace({ id, name, cwd: '/work/app' });
    sessions.forEach(([tool, status, minutes, title], i) => {
      const pane = ws.add({ agent: tool, cwd: `/work/${name.toLowerCase()}` }, i ? { id: i, dir: i % 2 ? 'row' : 'col' } : null);
      Object.assign(pane, { status, statusSince: now - minutes * MINUTE });
      if (title) pane.topic = title;
    });
    ws.focused = ws.order[0] ?? null;
    return ws;
  };
  const list = [
    make(1, 'App', [['claude', 'working', 2], ['copilot', 'waiting', 5], [null, 'shell', 0]]),
    make(2, 'Backend', [['agy', 'done', 12], ['codex', 'idle', 90]]),
    make(3, 'Docs', []),
  ];
  const stdout = { columns: cols, rows, write() { return true; } };
  const panel = new Panel({ settings, store: { dir: '/nowhere', write() {} }, onChange() {}, onCopy() {} });
  const view = { mode: 'normal', dialog: null };
  const placement = new Placement({ settings, stdout, panel });
  const workspaces = { list, active: list[0], updatePanel() {} };
  if (tab) {
    panel.follow({ pane: null, cwd: PROJECT, shared: false });
    panel.show(tab);
    panel.focused = false;
  }
  const renderer = new Renderer({ stdout, settings, workspaces, view, placement, panel, updates: { ready: false }, onFrame() {} });
  return { renderer, settings, view, workspaces, panel, stdout };
}

/** Each window to compare, as [name, options, what to do before drawing]. */
export const SCENES = [];
for (const theme of ['terminal', 'catppuccin-mocha', 'nord']) {
  for (const [cols, rows] of [[120, 32], [80, 20], [60, 12]]) {
    SCENES.push([`${theme} ${cols}x${rows}`, { cols, rows, settings: { theme } }]);
  }
  SCENES.push([`${theme} panel`, { cols: 120, rows: 32, settings: { theme }, panel: 'files' }]);
  SCENES.push([`${theme} keys`, { cols: 100, rows: 30, settings: { theme } }, ({ view }) => { view.mode = 'prefix'; }]);
  SCENES.push([`${theme} settings`, { cols: 100, rows: 30, settings: { theme } }, ({ view, settings }) => {
    view.dialog = new SettingsDialog(settings, { onChange() {}, onKeys() {} });
    // Where the tools are differs between computers.
    for (const row of view.dialog.rows) if (row.value) row.value = 'Not found';
  }]);
  SCENES.push([`${theme} help`, { cols: 100, rows: 30, settings: { theme } }, ({ view, settings }) => { view.dialog = new Help(settings.label('prefix')); }]);
  SCENES.push([`${theme} zoomed`, { cols: 100, rows: 24, settings: { theme, accent: 'green' } }, ({ workspaces, renderer }) => {
    workspaces.active.zoomed = true;
    renderer.say('Copied', 60_000);
  }]);
}
SCENES.push(['narrow sidebar, no reminder', { cols: 90, rows: 26, settings: { sidebarWidth: 20, keyReminder: false } }]);
SCENES.push(['resize mode', { cols: 90, rows: 26 }, ({ view }) => { view.mode = 'resize'; }]);

/** Draws a scene: { text, ansi, hits }. `ansi` is the hash of all that was sent; `hits`, what a click finds. */
export async function drawScene([, options, prepare = () => {}]) {
  const scene = setup(options);
  let ansi = '';
  scene.stdout.write = (data) => {
    ansi += data;
    return true;
  };
  prepare(scene);
  scene.renderer.draw();
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  scene.renderer.close();
  scene.panel.close?.();
  const { cols, rows } = options;
  const term = new xterm.Terminal({ cols, rows, allowProposedApi: true });
  await new Promise((resolve) => { term.write(ansi, resolve); });
  const text = Array.from({ length: rows }, (_, y) => term.buffer.active.getLine(y).translateToString(true));
  term.dispose();
  const name = (target) => target && Object.entries(target).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => `${k}=${v}`).join(',');
  const hits = [];
  for (let y = 0; y < rows; y++) {
    let row = '';
    let last = null;
    for (let x = 0; x < cols; x++) {
      const here = name(scene.renderer.hit(x, y)) ?? '';
      if (here !== last) row += `${x}:${here};`;
      last = here;
    }
    hits.push(row);
  }
  return { text, ansi: crypto.createHash('sha256').update(ansi).digest('hex'), hits };
}
