import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dayOf } from '../../src/agents/shared/daily.js';
import { Panel } from '../../src/ui/panel/index.js';
import { Grid, textWidth } from '../../src/ui/render.js';
import { Settings } from '../../src/system/settings.js';
import { createTheme } from '../../src/ui/theme.js';
import { parseClaude } from '../../src/agents/claude/usage.js';
import { tempDir } from '../helpers/temp.js';

const t = createTheme('terminal').main;
const make = (files = {}) => {
  const dir = tempDir();
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  const panel = new Panel({ settings: new Settings({ dir, write() {} }), store: { dir, write() {} }, onChange() {}, onCopy() {} });
  panel.follow({ pane: null, cwd: dir, shared: false });
  return panel;
};
const draw = (panel, w = 40, h = 12) => {
  const grid = new Grid(w + 2, h + 2);
  panel.draw(grid, t, { x: 1, y: 0, w, h }, true);
  return Array.from({ length: h + 2 }, (_, y) => grid.chars.slice(y * (w + 2), (y + 1) * (w + 2)).join(''));
};
const press = { kind: 'press', button: 0, x: 3, y: 3 };

test('a click on something that has just gone does nothing', () => {
  const panel = make({ a: '1' });
  for (const target of [{ row: 0 }, { back: true }, { plan: 1 }]) {
    for (const tab of ['files', 'plan', 'usage']) {
      if (tab === 'usage') panel.tab = tab; // Without reading any usage.
      else panel.show(tab);
      panel.mouse(press, target);
    }
    panel.close();
    panel.mouse(press, target);
    assert.equal(panel.focused, false);
  }
});

test('usage above the limit is a full bar', () => {
  const [{ rows }] = parseClaude(JSON.stringify({ result: 'Current week (all models): 105% used' }));
  assert.equal(rows[0].used, 1);
});

test('the position in a file is the one of the file on screen', () => {
  const panel = make({ 'a-long': 'x\n'.repeat(100), 'b-short': 'x\n' });
  panel.show('files');
  panel.view.open(0);
  assert.match(draw(panel)[2], / 0% /);
  panel.view.back();
  panel.view.open(1);
  assert.doesNotMatch(draw(panel)[2], /%/);
  panel.close();
});

test('every tab stays inside its area at any size', () => {
  const panel = make({ 'a.md': '# T\n\n| a | b |\n|-|-|\n| c | d |', 'b.js': 'x\n'.repeat(50) });
  const plans = [1, 2].map((n) => ({ file: path.join(panel.target.cwd, 'a.md'), changed: n }));
  const agent = { name: 'Claude Code', plans: () => ({ plans, note: 'A note that is long enough to need several lines in a narrow panel' }) };
  panel.follow({ ...panel.target, pane: { follow() {}, agent, conversation: 'x', cwd: '/', since: 0 } });
  const check = () => {
    for (let w = 1; w < 30; w++) {
      for (let h = 1; h < 16; h++) {
        const rows = draw(panel, w, h);
        assert.ok(rows.every((r, y) => (r[0] === ' ' && r[w + 1] === ' ' && (y < h || !r.trim()))), `${w}x${h}\n${rows.join('\n')}`);
      }
    }
  };
  panel.show('files');
  check();
  panel.view.open(0);
  check();
  panel.show('plan');
  check();
  panel.move('down');
  check();
  panel.toggleNote();
  check();
  panel.close();
});

test('the daily graph fits any width, and a click on a day shows its amount', () => {
  const panel = make();
  panel.settings.values.note = false;
  panel.tab = 'usage'; // Without reading any usage.
  const usage = panel.view;
  const agent = { id: 'x', name: 'Tool', unit: 'tokens' };
  usage.tools = [{ agent, groups: [], problem: '', dailyProblem: '' }];
  assert.match(draw(panel, 50, 30).join('\n'), /Nothing recorded/);
  const today = dayOf(Date.now());
  usage.history.add('x', { [today]: 4_000_000 });
  for (let w = 8; w < 130; w++) {
    const rows = draw(panel, w, 30);
    for (const r of rows) assert.deepEqual([r[0], r.at(-1)], [' ', ' '], `${w}`);
    if (w >= 12) assert.equal(rows.join('').match(/■/g).length, 1 + (rows.join('').match(/Less · (■ ?)*/)?.[0].match(/■/g)?.length ?? 0), `${w}`);
  }
  const grid = new Grid(50, 30);
  panel.draw(grid, t, { x: 0, y: 0, w: 50, h: 30 }, true);
  let spot;
  for (let y = 0; y < 30; y++) for (let x = 0; x < 50; x++) if (grid.hit(x, y)?.day?.day === today) spot ??= [x, y];
  assert.equal(grid.chars[spot[1] * 50 + spot[0]], '■');
  panel.mouse({ ...press, x: spot[0], y: spot[1] }, grid.hit(...spot));
  assert.match(draw(panel, 50, 30).join('\n'), /: 4\.0M tokens/);
  panel.mouse(press, grid.hit(...spot));
  assert.doesNotMatch(draw(panel, 50, 30).join('\n'), /: 4\.0M tokens/);
  usage.tools[0].dailyProblem = 'Couldn\'t read daily use';
  assert.match(draw(panel, 50, 30).join('\n'), /Couldn't read daily use[^]*Mon/);
});

test('the prompts of a session, with their answers', () => {
  const panel = make();
  panel.settings.values.note = false;
  panel.follow({ pane: null, cwd: '/', shared: false });
  panel.show('prompts');
  assert.match(draw(panel).join('\n'), /Open an AI session/);
  const ask = (text, answer = '', time = Date.now() - 3600_000 * 2) => ({ text, answer, time });
  const talk = { prompts: [ask('first\none 漢字', '# Yes\n\nIt **is**')], hasAnswers: true, refresh() {} };
  const pane = { agent: { name: 'Claude Code', talk() {} }, follow() {}, talk };
  panel.follow({ pane, cwd: '/', shared: false });
  panel.view.refresh();
  assert.match(draw(panel).join('\n'), /1 {2}first one 漢字 +2h/);
  for (let i = 2; i <= 12; i++) talk.prompts.push(ask(`number ${i}`, `answer ${i}`));
  panel.view.refresh();
  assert.match(draw(panel, 40, 12)[2], /12 {2}number 12/); // The newest is first, and chosen.
  const press = (...raws) => raws.forEach((raw) => panel.input({ type: 'key', raw }));
  press('\x1b[B', '\r');
  assert.match(draw(panel, 40, 12).join('\n'), /‹ 11 of 12 · 2h[^]*number 11[^]*answer 11/);
  // Another one arrives while reading.
  talk.prompts.push(ask('late'));
  panel.view.refresh();
  assert.match(draw(panel, 40, 12).join('\n'), /‹ 11 of 13/);
  press('\x1b[C', '\x1b[C', '\x1b[C');
  assert.match(draw(panel, 40, 12).join('\n'), /‹ 13 of 13[^]*No answer yet/);
  talk.prompts.at(-1).answer = 'here';
  assert.equal(panel.view.refresh(), true);
  assert.match(draw(panel, 40, 12).join('\n'), /here/);
  press('\x1b[H', '\x7f', '\x1b[F', '\r');
  assert.match(draw(panel, 40, 12).join('\n'), /‹ 1 of 13[^]*Yes/);
  for (let w = 1; w < 30; w++) {
    for (let h = 1; h < 14; h++) {
      const rows = draw(panel, w, h);
      assert.ok(rows.every((r, y) => r[0] === ' ' && r.at(-1) === ' ' && textWidth(r) === w + 2 && (y < h || !r.trim())), `${w}x${h}\n${rows.join('\n')}`);
    }
  }
  // Another conversation, with fewer.
  talk.prompts = [];
  panel.view.refresh();
  for (let w = 1; w < 30; w++) draw(panel, w, 12);
  assert.match(draw(panel).join('\n'), /Nothing asked yet/);
  press('\r', '\x1b[A', '\x1b[C');
  panel.close();
});
