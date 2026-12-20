import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { bin, unix } from '../helpers/window.js';
import { tempDir } from '../helpers/temp.js';

test('doctor reports the system, the terminal and each tool', unix, async () => {
  const dir = fs.realpathSync(tempDir());
  const state = path.join(dir, 'state');
  fs.mkdirSync(state);
  // Stand-ins for the tools, set in Settings, so the real ones are never run. Codex says it can't resume.
  const tools = {};
  for (const [command, flags] of Object.entries({ claude: '--session-id --resume', copilot: '--session-id', codex: '', agy: '--continue' })) {
    tools[`${command}Path`] = path.join(dir, command);
    fs.writeFileSync(tools[`${command}Path`], `#!/bin/sh\n[ "$1" = --version ] && echo "${command} 9.9" || echo "usage: ${flags}"\n`, { mode: 0o755 });
  }
  fs.writeFileSync(path.join(state, 'settings.json'), JSON.stringify(tools));
  const { stdout } = await promisify(execFile)(process.execPath, [bin, 'doctor'], {
    env: { ...process.env, HOME: dir, KITTMUX_STATE_DIR: state, SHELL: '/bin/sh' },
  });
  for (const line of [/ok {4}Node: v\d+/, /info {2}State folder: .*state/, /ok {4}Shell: \/bin\/sh/, /ok {4}Opens a terminal/,
    /ok {4}Leaves nothing running after close/, /ok {4}Claude Code: claude 9\.9 \(.*claude\)/, /info {4}Found: where Settings says/,
    /ok {6}Resume support: --session-id, --resume/, /warn {4}Resume support: --last not in its help/, /All required checks passed/]) {
    assert.match(stdout, line);
  }
});
