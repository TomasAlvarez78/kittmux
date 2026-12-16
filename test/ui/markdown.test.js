import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMarkdown, formatPlain, inline } from '../../src/ui/markdown.js';
import { Grid, textWidth } from '../../src/ui/render.js';
import { createTheme } from '../../src/ui/theme.js';
import { Viewer } from '../../src/ui/viewer.js';

const text = (lines) => lines.map((l) => l.spans.map(([s]) => s).join('').trimEnd());
const md = (source, width = 40) => text(formatMarkdown(source, width));

test('inline formatting', () => {
  assert.deepEqual(inline('a **b _c_** `d*e*` ~~f~~'), [
    ['a ', 'text'], ['b ', 'text|b'], ['c', 'text|bi'], [' ', 'text'], ['d*e*', 'code'], [' ', 'text'], ['f', 'text|s'],
  ]);
  assert.deepEqual(inline('snake_case_name 2 * 3 * 4 \\*no\\* **open'), [['snake_case_name 2 * 3 * 4 *no* **open', 'text']]);
  assert.deepEqual(inline('[docs](http://x.y/a_(b)) ![pic](p.png) &lt;b&gt;'), [
    ['docs', 'link|u'], [' (http://x.y/a_(b))', 'dim'], [' ', 'text'], ['[image: pic]', 'dim'], [' <b>', 'text'],
  ]);
  assert.deepEqual(inline('***x***'), [['x', 'text|bi']]);
  assert.deepEqual(inline('``a`b`` `'), [['a`b', 'code'], [' `', 'text']]);
});

test('blocks', () => {
  assert.deepEqual(md('---\ntitle: x\n---\n# One\ntwo\nthree\n\n<!-- no -->\n## Four'), ['title: x', '', 'One', '─'.repeat(40), 'two three', '', 'Four']);
  assert.deepEqual(md('- a\n  more\n  - b\n    1. c\n- [x] d\n\n  e'), ['• a more', '  • b', '    1. c', '☑ d', '', '  e']);
  assert.deepEqual(md('> q\n> - r\n\n***'), ['│ q', '│ • r', '', '─'.repeat(40)]);
  assert.deepEqual(md('```js\nif (a) {\n\tb();\n}\n```\nafter'), ['  if (a) {', '      b();', '  }', 'after']);
  assert.deepEqual(md('```\nnever closed'), ['  never closed']);
  assert.deepEqual(md('one  \ntwo\\\nthree'), ['one', 'two', 'three']);
  assert.deepEqual(md(''), []);
});

test('tables fit, or become lists when there is no room', () => {
  const source = '| A | Long name |\n|---|:-:|\n| `x|y` | one two three four five six |\n| 漢字 | b |';
  assert.deepEqual(md(source, 24), [
    'A    │ Long name',
    '─────┼──────────────────',
    'x|y  │ one two three',
    '     │ four five six',
    '漢字 │ b',
  ]);
  assert.deepEqual(md(source, 12)[0], 'A: x|y');
});

test('nothing is ever wider than the space', () => {
  const source = '# A title that is long\n\n- item with `code words` and averyveryverylongwordwithoutspaces\n  - 漢字漢字漢字漢字\n\n> quote in here\n\n| a | b |\n|-|-|\n| some words | more words here |\n\n```\nlong code line here\n```\n---\n';
  for (let width = 6; width < 60; width++) {
    for (const lines of [formatMarkdown(source, width), formatPlain(source, width)]) {
      for (const line of text(lines)) assert.ok(textWidth(line) <= width, `${width}: ${line}`);
    }
  }
});

test('hard input is handled quickly', () => {
  const start = Date.now();
  for (const source of ['*'.repeat(200_000), '[('.repeat(50_000), '> '.repeat(5000), '`a '.repeat(50_000), `|${'a|'.repeat(5000)}\n|${'-|'.repeat(5000)}`, '<!--', '_a '.repeat(6000), '[a '.repeat(6000)]) formatMarkdown(source, 40);
  assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`);
});

test('copied text has no line numbers, and wrapped lines are joined', () => {
  const t = createTheme('terminal').main;
  const all = (v) => {
    v.select({ x: 0, line: 0 }, { x: 99, line: 99 });
    return v.selectedText();
  };
  const v = new Viewer();
  const grid = new Grid(20, 10);
  v.show('a', 'one two three four five six\n\n- item that is long enough to wrap', true);
  v.draw(grid, t, { x: 0, y: 0, w: 20, h: 10 });
  assert.equal(all(v), 'one two three four five six\n\n• item that is long enough to wrap');
  v.show('b', 'a\n\tabcdefghijklmnopqrstuvwxyz\n', false);
  v.draw(grid, t, { x: 0, y: 0, w: 20, h: 10 });
  assert.equal(v.lines[1].spans[0][0], '2  ');
  assert.equal(all(v), 'a\n    abcdefghijklmnopqrstuvwxyz');
});

test('control codes in a file never reach the terminal', () => {
  const grid = new Grid(30, 3);
  const v = new Viewer();
  for (const markdown of [true, false]) {
    v.show(markdown, 'safe \x1b]52;c;xx\x07 \x1b[31mred\x9b1m', markdown);
    v.draw(grid, createTheme('terminal').main, { x: 0, y: 0, w: 30, h: 3 });
    assert.doesNotMatch(grid.chars.join(''), /\p{Cc}/u);
  }
});
