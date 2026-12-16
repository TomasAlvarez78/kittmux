import test from 'node:test';
import assert from 'node:assert/strict';
import { agents, findAgent } from '../../src/agents/index.js';
import { detect, region } from '../../src/terminal/detect.js';

const check = (tool, input, state) => {
  const r = detect(findAgent(tool).rules, input);
  assert.equal(r.state, state, `${tool}: matched ${r.rule}`);
};
const line = '─'.repeat(40);

test('every rule uses a known region', () => {
  for (const a of agents) for (const r of a.rules) assert.equal(typeof region(r.region, { screen: 'a' }), 'string');
});

test('Claude Code', () => {
  const prompt = `${line}\n❯ \n${line}\n  ? for shortcuts`;
  check('claude', { screen: prompt, title: '✳ Claude Code' }, 'idle');
  check('claude', { screen: prompt, title: '⠂ Fixing tests' }, 'working');
  check('claude', { screen: `✻ Thinking… (12s · esc to interrupt)\n\n${prompt}` }, 'working');
  check('claude', { screen: `${line}\n Bash command\n   rm x\n Do you want to proceed?\n ❯ 1. Yes\n   2. No\n\n Esc to cancel · Tab to amend` }, 'waiting');
  check('claude', { screen: ' ❯ No, exit\n   Yes, I trust this folder\n\n enter to confirm · esc to cancel' }, 'waiting');
  check('claude', { screen: 'Showing detailed transcript · ctrl+o to toggle' }, null);
});

test('Copilot CLI', () => {
  check('copilot', { screen: '❯ ' }, 'idle');
  check('copilot', { screen: '● Thinking (esc to cancel)' }, 'working');
  check('copilot', { screen: '│ ❯ 1. Yes\n│   2. No\n│ Enter to select · Esc to cancel │' }, 'waiting');
  // In a narrow pane the hint wraps, with the box's border in the middle of it.
  check('copilot', { screen: '││ ❯ 1. Yes                                             │\n││ ↑/↓ to navigate · pgup/pgdn to scroll · enter to select · esc to     │\n││ cancel      │' }, 'waiting');
  check('copilot', { screen: '● Press enter to select a file\n❯ ' }, 'idle');
});

test('Codex CLI', () => {
  check('codex', { screen: '› Ask Codex', title: 'project' }, 'idle');
  check('codex', { screen: '› Ask Codex', title: '⠹ project' }, 'working');
  check('codex', { screen: '› Ask Codex', title: 'Action Required' }, 'waiting');
  check('codex', { screen: '• Working (12s • esc to interrupt)\n\n› Ask Codex' }, 'working');
  check('codex', { screen: 'Allow command?\n yes (y)' }, 'waiting');
});

test('Antigravity CLI', () => {
  check('agy', { screen: `${line}\n>\n${line}\n? for shortcuts` }, 'idle');
  check('agy', { screen: `⣾ Thinking\n${line}\n>\n${line}\nesc to cancel` }, 'working');
  check('agy', { screen: 'Run ls?\n↑/↓ Navigate · tab Amend · ctrl+g edit command\nesc to cancel' }, 'waiting');
});
