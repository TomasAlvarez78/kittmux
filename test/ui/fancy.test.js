import test from 'node:test';
import assert from 'node:assert/strict';
import { drawScene } from '../helpers/scenes.js';

const skip = process.platform === 'win32' && 'uses a fixed Unix path';
const fancy = (cols, rows, settings = {}, prepare) => drawScene(['fancy', { cols, rows, settings: { style: 'fancy', theme: 'nord', ...settings } }, prepare]);

test('in the Fancy style, the focused pane has a thicker line, and the last row counts the sessions', { skip }, async () => {
  const { text } = await fancy(120, 32);
  assert.match(text[0], /1 Claude Code .*━━━│ 2 Copilot CLI .*──$/);
  assert.match(text.at(-1), /Ctrl\+B then \? for keys +\[1 waiting\] \[1 done\] \[1 working\] {2}⚙ Settings $/);
});

test('the counts make way for messages, the zoom mark and narrow windows', { skip }, async () => {
  const zoomed = await fancy(100, 24, {}, ({ workspaces }) => { workspaces.active.zoomed = true; });
  assert.match(zoomed.text.at(-1), /\[1 working\] {2}ZOOMED {2}⚙ Settings $/);
  const said = await fancy(100, 24, {}, ({ renderer }) => renderer.say('A message long enough to need the room for itself and more', 60_000));
  assert.match(said.text.at(-1), /^ A message long enough .* \[1 waiting\] \[1 done\] {2}⚙ Settings $/);
  for (const cols of [24, 28, 32, 36]) {
    const { text } = await fancy(cols, 20, {}, ({ workspaces }) => { workspaces.active.zoomed = true; });
    assert.match(text.at(-1), / ZOOMED {2}⚙ Settings $/, text.at(-1));
    assert.match((await fancy(cols, 20)).text.at(-1), / ⚙ Settings $/);
  }
  // With room for only one, it's the one that needs the user.
  const one = await fancy(52, 20);
  assert.match(one.text.at(-1), /keys +\[1 waiting\] {2}⚙ Settings $/, one.text.at(-1));
  for (const cols of [40, 50, 60]) {
    const { text } = await fancy(cols, 20);
    const last = text.at(-1);
    assert.match(last, /^ Ctrl\+B then \? for keys/, last);
    assert.ok(!/\[\d+ \w+$/.test(last.replace(/ +⚙ Settings $/, '')), `a count is cut: ${last}`);
  }
});

test('the Fancy style doesn\'t move what a click finds in the panes or the last row', { skip }, async () => {
  const plain = await drawScene(['plain', { cols: 120, rows: 32, settings: { theme: 'nord' } }]);
  const boxed = await fancy(120, 32);
  // The sidebar changes on purpose; the rest of each row must not.
  const after = (rows) => rows.map((row) => row.split(';').filter((part) => Number(part.split(':')[0]) >= 25).join(';'));
  assert.deepEqual(after(boxed.hits), after(plain.hits));
});

test('the Fancy side panel is a box, with the to-do in another, and clicks land where they did', { skip }, async () => {
  for (const inNote of [false, true]) {
    const options = { cols: 120, rows: 32, panel: 'files', inNote };
    const plain = await drawScene(['plain', { ...options, settings: { theme: 'nord' } }]);
    const boxed = await drawScene(['fancy', { ...options, settings: { theme: 'nord', style: 'fancy' } }]);
    const after = (rows) => rows.map((row) => row.split(';').filter((part) => Number(part.split(':')[0]) >= 25).join(';'));
    assert.deepEqual(after(boxed.hits), after(plain.hits));
    const panel = boxed.text.map((row) => row.slice(75));
    assert.match(panel[1], /^╭━━━━━─+╮$/);
    assert.ok(panel.some((row) => /^├── TODO\.md · Saved ─+ × ─┤$/.test(row)), panel.join('\n'));
    assert.match(panel[30], /^╰─ .*╯$/);
  }
});

test('the Fancy side panel keeps its box whole at any width', { skip }, async () => {
  for (const [tab, width] of [24, 25, 26, 28, 30, 31, 32, 33, 36, 40, 46].flatMap((n) => ['files', 'plan', 'prompts', 'usage'].map((name) => [name, n]))) {
    const { text } = await drawScene(['fancy', { cols: 140, rows: 30, panel: tab, settings: { style: 'fancy', panelWidth: width } }]);
    const panel = text.slice(0, -1).map((row) => row.slice(140 - width));
    const where = `${tab} ${width}:\n${panel.join('\n')}`;
    // The open tab is underlined with a thick line, if its name is shown.
    const name = { files: 'Files', plan: 'Plan', prompts: 'Prompts', usage: 'Usage' }[tab];
    const at = panel[0].indexOf(name);
    if (at > 0) assert.equal(panel[1].slice(at, at + name.length), '━'.repeat(name.length), where);
    assert.equal(panel[1][1], '╭', where);
    assert.equal(panel[1].at(-1), '╮', where);
    for (const row of panel.slice(2, -1)) assert.ok('│├'.includes(row[1]) && '│┤'.includes(row.at(-1)), where);
    assert.equal(panel.at(-1)[1], '╰', where);
    assert.equal(panel.at(-1).at(-1), '╯', where);
  }
});
