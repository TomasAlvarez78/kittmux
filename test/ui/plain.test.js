import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SCENES, drawScene } from '../helpers/scenes.js';

// How kittmux looked before the Fancy style. The Plain style must stay exactly so: every character, colour, and
// place a click lands. After a change meant to show, run with KITTMUX_SNAPSHOT=write and check the difference.
const FILE = new URL('./plain.snapshot.json', import.meta.url);
const skip = process.platform === 'win32' && 'uses a fixed Unix path';

test('the Plain style looks as it always did', { skip }, async () => {
  const drawn = {};
  for (const scene of SCENES) drawn[scene[0]] = await drawScene(scene);
  if (process.env.KITTMUX_SNAPSHOT === 'write') fs.writeFileSync(FILE, `${JSON.stringify(drawn, null, 1)}\n`);
  const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  assert.deepEqual(Object.keys(drawn), Object.keys(saved));
  for (const [name, { text, hits, ansi }] of Object.entries(drawn)) {
    assert.deepEqual(text, saved[name].text, `${name}: the text changed`);
    assert.deepEqual(hits, saved[name].hits, `${name}: what a click finds changed`);
    assert.equal(ansi, saved[name].ansi, `${name}: the colours or the cursor changed`);
  }
});
