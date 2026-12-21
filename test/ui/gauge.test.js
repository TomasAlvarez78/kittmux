import test from 'node:test';
import assert from 'node:assert/strict';
import { drawGauge, gauge } from '../../src/ui/gauge.js';
import { Grid, textWidth } from '../../src/ui/render.js';
import { createTheme } from '../../src/ui/theme.js';

test('the gauge fills a square for each fifth, in the colour of how full it is', () => {
  const cases = [
    [0, '□□□□□ 0%', 'done'], [9, '□□□□□ 9%', 'done'], [10, '■□□□□ 10%', 'done'], [49, '■■□□□ 49%', 'done'],
    [50, '■■■□□ 50%', 'working'], [62, '■■■□□ 62%', 'working'], [80, '■■■■□ 80%', 'working'],
    [81, '■■■■□ 81%', 'waiting'], [100, '■■■■■ 100%', 'waiting'], [130, '■■■■■ 130%', 'waiting'],
  ];
  for (const [percent, text, level] of cases) {
    const g = gauge(percent);
    assert.deepEqual([g.text, g.level, g.filled], [text, level, [...text].filter((c) => c === '■').length], `${percent}%`);
    assert.equal(textWidth(g.text), g.text.length);
  }

  for (const name of ['terminal', 'nord']) {
    const t = createTheme(name).main;
    const grid = new Grid(20, 1);
    assert.equal(drawGauge(grid, 2, 0, 62, t, 18), 12);
    assert.equal(grid.chars.join(''), '  ■■■□□ 62%         ');
    assert.deepEqual(grid.styles.slice(2, 12), [t.working, t.working, t.working, t.dim, t.dim, t.dim, t.dim, t.dim, t.dim, t.dim]);
    assert.deepEqual([drawGauge(grid, 0, 0, 89, t, 10), grid.styles[0]], [10, t.waiting]);
    assert.deepEqual([drawGauge(grid, 0, 0, 30, t, 10), grid.styles[0]], [10, t.done]);
  }

  // Short of room, nothing at all.
  const t = createTheme('terminal').main;
  const grid = new Grid(20, 1);
  assert.equal(drawGauge(grid, 3, 0, 62, t, 9), 3);
  assert.equal(grid.chars.join('').trim(), '');
});
