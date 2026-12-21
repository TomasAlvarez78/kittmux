import test from 'node:test';
import assert from 'node:assert/strict';
import { drawScene } from '../helpers/scenes.js';

const skip = process.platform === 'win32' && 'uses a fixed Unix path';
// Nord's colours, as the terminal reports them.
const NORD = { border: 0x4c566a, accent: 0x88c0d0, orange: 0xd08770, blue: 0x81a1c1 };
// What a click at x on a row of `hits` finds.
const hitAt = (hits, x, y) => hits[y].split(';').filter((part) => part && Number(part.split(':')[0]) <= x).at(-1);
const fancy = (cols, rows, settings = {}, prepare) => drawScene(['fancy', { cols, rows, settings: { style: 'fancy', theme: 'nord', ...settings } }, prepare]);

test('in the Fancy style, pane titles take their tool\'s colour, and the last row counts the sessions', { skip }, async () => {
  const { text, fg } = await fancy(120, 32);
  assert.match(text[0], /╭ 1 Claude Code .*─╮ ╭ 2 Copilot CLI .*─╮$/);
  const colourOf = (name) => fg[0][text[0].indexOf(name)];
  assert.equal(colourOf('Claude Code'), NORD.orange);
  assert.equal(colourOf('Copilot CLI'), NORD.blue);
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

test('the Fancy style doesn\'t move what a click finds in the side panel or the last row, and a click in a session reaches the same cell', { skip }, async () => {
  const options = { cols: 120, rows: 32, panel: 'files' };
  const plain = await drawScene(['plain', { ...options, settings: { theme: 'nord' } }]);
  const boxed = await drawScene(['fancy', { ...options, settings: { theme: 'nord', style: 'fancy' } }]);
  // The sidebar and the panes change on purpose; the side panel, from column 74, and the last row must not.
  const after = (rows) => rows.map((row) => row.split(';').filter((part) => Number(part.split(':')[0]) >= 74).join(';'));
  assert.deepEqual(after(boxed.hits.slice(0, -1)), after(plain.hits.slice(0, -1)));
  assert.equal(boxed.hits.at(-1), plain.hits.at(-1));
  // Inside the box, the first cell of a session is the first cell of its terminal.
  assert.match(hitAt(boxed.hits, 26, 1), /type=pane,inner=\{x=26,y=1,/);
  assert.match(hitAt(plain.hits, 25, 1), /type=pane,inner=\{x=25,y=1,/);
});

test('in the Fancy style every pane is in a box, the focused one in the selected colour', { skip }, async () => {
  const { text, fg, hits } = await fancy(120, 32);
  // Claude Code on the left has the focus; Copilot CLI on the right, and the shell below it, don't.
  const right = text[0].indexOf('╮', 25); // The sidebar has boxes too, before column 25.
  assert.equal(text[0][25], '╭');
  for (const y of [1, 15, 29]) assert.equal(text[y][25] + text[y][right], '││', `${y}\n${text.join('\n')}`);
  assert.equal(text[30].slice(25, right + 1), `╰${'─'.repeat(right - 26)}╯`);
  assert.equal(text[5][right + 1], ' '); // No divider between boxes.
  for (const [x, y] of [[25, 0], [25, 10], [right, 30]]) assert.equal(fg[y][x], NORD.orange, `${x},${y}`);
  const other = text[0].indexOf('╭', right);
  assert.equal(fg[0][other], NORD.border);
  assert.equal(fg[5][other], NORD.border);
  // A shell takes the accent when it has the focus.
  const shell = await fancy(120, 32, {}, ({ workspaces }) => { workspaces.active.focused = workspaces.active.order[2]; });
  const y = shell.text.findIndex((row, i) => i && row.includes('3 Shell'));
  assert.equal(shell.fg[y][shell.text[y].indexOf('╭', 26)], NORD.accent);
  // While the side panel has the keyboard, no pane is in the selected colour.
  const away = await drawScene(['fancy', { cols: 120, rows: 32, panel: 'files', inNote: true, settings: { style: 'fancy', theme: 'nord' } }]);
  assert.equal(away.fg[0][25], NORD.border);
  // A click on a side or the bottom border focuses the pane: it is the pane's, and reaches its nearest cell.
  for (const [x, cy] of [[25, 5], [right, 5], [30, 30]]) assert.match(hitAt(hits, x, cy), /type=pane,inner=\{x=26,y=1,/, `${x},${cy}`);
  // A pane too small for anything inside draws its edges, and nothing is clicked in it as a session.
  for (const rows of [1, 2, 3, 4]) {
    const tiny = await fancy(30, rows + 1, {}, ({ workspaces }) => { workspaces.active.zoomed = true; });
    assert.ok(tiny.text.slice(0, -1).every((row) => row.length <= 30), tiny.text.join('\n'));
    assert.equal(tiny.text[0][0], '╭');
    if (rows > 1) assert.match(tiny.text[rows - 1], /^╰─+╯$/, tiny.text.join('\n'));
    assert.equal(tiny.hits.slice(0, rows).some((row) => row.includes('type=pane')), rows > 2, tiny.hits.join('\n'));
  }
});

test('moving the focus doesn\'t resize a session in the Fancy style', { skip }, async () => {
  const panes = (hits) => hits.slice(0, -1).map((row) => row.split(';').filter((part) => part.includes('type=pane')).join(';'));
  const first = await fancy(120, 32);
  const second = await fancy(120, 32, {}, ({ workspaces }) => { workspaces.active.focused = workspaces.active.order[1]; });
  assert.deepEqual(panes(second.hits), panes(first.hits));
  assert.ok(panes(first.hits).some(Boolean));
});

test('the Fancy side panel is a box, with the to-do in another, and clicks land where they did', { skip }, async () => {
  for (const inNote of [false, true]) {
    const options = { cols: 120, rows: 32, panel: 'files', inNote };
    const plain = await drawScene(['plain', { ...options, settings: { theme: 'nord' } }]);
    const boxed = await drawScene(['fancy', { ...options, settings: { theme: 'nord', style: 'fancy' } }]);
    // The panes move on purpose; the side panel, from column 74, must not.
    const after = (rows) => rows.map((row) => row.split(';').filter((part) => Number(part.split(':')[0]) >= 74).join(';'));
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

test('in the Fancy style, the context gauge stays inside the pane\'s box', { skip }, async () => {
  const used = ({ workspaces }) => {
    const [claude, copilot] = workspaces.active.order.map((id) => workspaces.active.panes.get(id));
    claude.context = 62;
    copilot.context = 89;
  };
  const { text } = await fancy(120, 12, {}, used);
  assert.match(text[0], /╭ 1 Claude Code ● working ■■■□□ 62% .*╮ ╭ 2 Copilot CLI ▲ waiting for you ■■■■□ 89% ─*╮$/);
  // Just room for it before the corner, and then one column short, where it would cover the corner.
  assert.match((await fancy(116, 12, {}, used)).text[0], /╭ 2 Copilot CLI ▲ waiting for you ■■■■□ 89% ╮$/);
  assert.match((await fancy(115, 12, {}, used)).text[0], /╭ 2 Copilot CLI ▲ waiting for you [^■□]*╮$/);
  // Narrower, the gauge gives way and the box keeps its corner.
  const narrow = await fancy(60, 12, {}, used);
  assert.match(narrow.text[0], /^╭ 1 Claude Code ● working ─+╮ ╭ 2 Copilot CLI ▲ waiting f…╮$/);
});
