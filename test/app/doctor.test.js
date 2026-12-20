import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { agents } from '../../src/agents/index.js';
import { SETTINGS } from '../../src/system/settings.js';
import { bin, unix } from '../helpers/window.js';
import { tempDir } from '../helpers/temp.js';

test('doctor reports the system, the terminal and each tool', unix, async () => {
  const dir = fs.realpathSync(tempDir());
  const state = path.join(dir, 'state');
  fs.mkdirSync(state);
  // Every tool is set in Settings to a stand-in, so the real ones are never run. Codex says it can't resume.
  const tools = {};
  for (const agent of agents) {
    const key = Object.keys(SETTINGS).find((k) => SETTINGS[k].command === agent.command);
    assert.ok(key, `${agent.name} can't be set in Settings`);
    tools[key] = path.join(dir, agent.command);
    const flags = agent.id === 'codex' ? '' : agent.expects.join(' ');
    fs.writeFileSync(tools[key], `#!/bin/sh\n[ "$1" = --version ] && echo "${agent.command} 9.9" || echo "usage: ${flags}"\n`, { mode: 0o755 });
  }
  fs.writeFileSync(path.join(state, 'settings.json'), JSON.stringify(tools));
  const { stdout } = await promisify(execFile)(process.execPath, [bin, 'doctor'], {
    env: { ...process.env, HOME: dir, KITTMUX_STATE_DIR: state, SHELL: '/bin/sh' },
  });
  for (const line of [/ok {4}Node: v\d+/, /info {2}State folder: .*state/, /ok {4}Shell: \/bin\/sh/, /ok {4}Opens a terminal/,
    /ok {4}Leaves nothing running after close/, /ok {6}Resume support: --session-id, --resume/,
    /warn {4}Resume support: --last not in its help/, /All required checks passed/]) {
    assert.match(stdout, line);
  }
  for (const agent of agents) assert.ok(stdout.includes(`ok    ${agent.name}: ${agent.command} 9.9 (${path.join(dir, agent.command)})`), agent.name);
  assert.equal(stdout.match(/Found: where Settings says/g).length, agents.length);
});
