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
