import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { drawCat, meow, setKittyMode } from '../../src/ui/cats.js';
import { Help } from '../../src/ui/dialogs/index.js';
import { Note } from '../../src/ui/note/index.js';
import { Grid, textWidth } from '../../src/ui/render.js';
import { drawSidebar } from '../../src/ui/sidebar/index.js';
import { createTheme } from '../../src/ui/theme.js';
import { Workspace } from '../../src/app/workspace.js';
import { tempDir } from '../helpers/temp.js';

const t = createTheme('terminal').main;
const screen = (grid) => Array.from({ length: grid.rows }, (_, y) => grid.chars.slice(y * grid.cols, (y + 1) * grid.cols).join(''));

test('there are no cats unless they are asked for', () => {
  const grid = new Grid(30, 10);
  drawCat(grid, '', { x: 0, y: 0, w: 30, h: 10 });
  assert.equal(grid.chars.join('').trim(), '');
  assert.equal(meow('working'), 'working');
});

test('cats only sit where there is room, and never on the text', (c) => {
  setKittyMode(true);
  c.after(() => setKittyMode(false));
  assert.equal(meow('working'), 'meowrking');
  assert.equal(meow('constructor'), 'constructor');
  for (const pose of ['sitting', 'asking', 'happy', 'asleep', 'stretching']) {
    for (let w = 1; w < 16; w++) {
      for (let h = 1; h < 6; h++) {
        const grid = new Grid(20, 8);
        drawCat(grid, '', { x: 2, y: 1, w, h }, pose);
        screen(grid).forEach((r, y) => {
          const part = r.slice(0, 2) + r.slice(2 + w) + (y < 1 || y > h ? r : '');
          assert.equal(part.trim(), '', `${pose} ${w}x${h}`);
        });
      }
    }
  }
  // The sidebar has the same lists with them as without.
  const ws = new Workspace({ id: 1, name: 'Main', cwd: '/' });
  for (let i = 0; i < 3; i++) ws.add({ agent: null, cwd: `/folder${i}` }, i ? { id: i, dir: 'col' } : null);
  let cats = 0;
  for (let h = 1; h < 45; h++) {
    const draw = (kitty) => {
      setKittyMode(kitty);
      const grid = new Grid(25, h);
      drawSidebar(grid, { workspaces: [ws], active: ws, width: 25, height: h, theme: t, reminder: 'Ctrl+B' });
      return screen(grid);
    };
    const [plain, kitty] = [draw(false), draw(true)];
    kitty.forEach((r, y) => {
      if (/_/.test(r)) cats++;
      if (plain[y].replace('│', '').trim()) assert.equal(r.replace(/\+ Mew/, '+ New').replace('Hisstory ', 'History  '), plain[y]);
      assert.ok(textWidth(r) <= 25);
    });
  }
  assert.ok(cats > 5);
  const help = new Grid(100, 45);
  new Help('Ctrl+B').draw(help, t);
  assert.match(screen(help).join('\n'), /new session +.*[^]*\^\.\^/);

  // What's saved has no cats in it.
  const dir = tempDir();
  const note = new Note(dir, () => {});
  const grid = new Grid(40, 12);
  note.draw(grid, t, { x: 0, y: 0, w: 40, h: 12 }, true);
  assert.match(screen(grid).join('\n'), /meow\.[^]*=\^\.\^=/);
  for (const raw of 'working') note.input({ type: 'key', raw });
  note.save();
  assert.equal(fs.readFileSync(path.join(dir, 'TODO.md'), 'utf8'), 'working');
});
