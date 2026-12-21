import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { setup, unix } from '../helpers/window.js';

test('kitty mode has cats, but not in sessions or the clipboard', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  await s.click('⚙ Settings');
  await s.choose('Kitty mode');
  await s.keys('l', '\x1b');
  await s.sees(/\+ Mew session[^]*-\.-[^]*╭─ Ctrl/);
  await s.keys(...'echo working idle $((1+1))', '\r');
  await s.sees(/│working idle 2/);
  await s.drag([s.at('working idle 2')[0], s.at('working idle 2')[1]], [s.at('working idle 2')[0] + 13, s.at('working idle 2')[1]]);
  assert.equal(s.clipboard, 'working idle 2');
  await s.keys('\x02', 'x');
  await sleep(200);
  if (/Are you sure/.test(s.screen())) await s.keys('y');
  await s.sees(/o\.o[^]*No sessions yet, meow/);
  await s.quits();
});

test('tools outside PATH are found, and Settings can say where one is', unix, async () => {
  const { dir, open } = setup();
  const tool = (folder, says) => {
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
    fs.writeFileSync(path.join(dir, folder, 'codex'), `#!/bin/sh\necho ${says}\nread -r line\n`, { mode: 0o755 });
  };
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 'c', '3');
  await s.sees(/Codex CLI \(not found\)[^]*Set where it is in Settings/);
  await s.keys('\x1b');
  await sleep(100);
  tool('.local/bin', 'usual-one');
  await s.keys('\x02', 'c', '3', '\r', '\r');
  await s.sees(/usual-one/);

  tool('odd place', 'odd-one');
  await s.keys('\x02', 's');
  await s.sees(/Settings ─/);
  await s.choose('Codex CLI');
  await s.sees(/❯ Codex CLI +~\/\.local\/bin\/codex ›/);
  await s.keys('\r');
  await s.sees(/Where is Codex CLI\?[^]*Found .*codex/);
  await s.keys('\x15', 'nowhere', '\r');
  await s.sees(/There's no codex here/);
  // A pasted path can be the file itself, with quotes around it.
  await s.keys('\x15', `\x1b[200~"${path.join(dir, 'odd place', 'codex')}"\x1b[201~`);
  await s.sees(/Found .*odd place\/codex/);
  await s.keys('\r');
  await s.sees(/❯ Codex CLI +~\/odd place\/codex ›/);
  await s.keys('\x1b');
  await sleep(100);
  await s.keys('\x02', 'c', '3', '\r', '\r');
  await s.sees(/odd-one/);
  await s.quits();

  // It's remembered, and clearing it goes back to looking for it.
  s = open();
  await s.sees(/odd-one/);
  await s.keys('\x02', 's');
  await s.sees(/Settings ─/);
  await s.choose('Codex CLI');
  await s.keys('\r', '\x15');
  await s.sees(/Where is Codex CLI/);
  await s.keys('\r');
  await s.sees(/❯ Codex CLI +~\/\.local\/bin\/codex ›/);
  await s.keys('\x1b');
  await sleep(100);
  await s.quits();
});

test('changing the style resizes the sessions', unix, async () => {
  const { open } = setup();
  const s = open('shell');
  await s.sees(/1 Shell/);
  const size = async (mark) => {
    await s.keys(...`echo ${mark} $(stty size)`, '\r');
    const said = new RegExp(`${mark} (\\d+) (\\d+)`);
    await s.sees(said);
    const [, rows, cols] = said.exec(s.screen()).map(Number);
    return { rows, cols };
  };
  const plain = await size('plain');
  await s.click('⚙ Settings');
  await s.choose('Style');
  await s.keys('l', '\x1b');
  await s.sees(/╭ 1 Shell/);
  // The box takes a column on each side and the bottom row.
  assert.deepEqual(await size('fancy'), { rows: plain.rows - 1, cols: plain.cols - 2 });
  await s.quits();
});

test('settings apply at once and survive a restart', unix, async () => {
  const { dir, open } = setup();
  const saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'state', 'settings.json'), 'utf8'));
  const cell = (s, x, y) => s.term.buffer.active.getLine(y).getCell(x);
  let s = open('shell');
  await s.sees(/1 Shell/);
  await s.keys('\x02', 's');
  await s.sees(/Settings/);
  // Down to the theme, then one step to Catppuccin Mocha.
  await s.choose('Theme');
  await s.keys('l');
  await s.sees(/❯ Theme +‹ Catppuccin Mocha ›/);
  assert.equal(saved().theme, 'catppuccin-mocha');
  await s.choose('Command key');
  await s.keys('l', '\x1b');
  await s.sees(/Ctrl\+A then \?/);
  const checkColours = () => {
    assert.equal(cell(s, 1, 1).getBgColor(), 0x181825); // Sidebar: Mantle
    assert.equal(cell(s, 1, 1).getFgColor(), 0xcdd6f4); // Text
    assert.equal(cell(s, 26, 0).getBgColor(), 0x1e1e2e); // Title row: Base
    assert.equal(cell(s, 26, 0).getFgColor(), 0xcba6f7); // Mauve
  };
  checkColours();
  // The old command key now belongs to the program.
  await s.keys('\x01', 'b');
  await s.sees(/^ 1 Shell/);
  await s.keys('\x01', 'b', '\x01', 'q');
  assert.equal(await s.exited, 0);

  s = open();
  await s.sees(/1 Shell/);
  await sleep(100);
  checkColours();
  await s.keys('\x01', 's', 'k');
  await s.sees(/❯ See all keys/);
  await s.keys('\r');
  await s.sees(/Press Ctrl\+A, then/);
  await s.keys(' ', '\x01', 'q');
  assert.equal(await s.exited, 0);
});
