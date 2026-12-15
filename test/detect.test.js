import test from 'node:test';
import assert from 'node:assert/strict';
import { agents, findAgent } from '../src/agents/index.js';
import { detect, region } from '../src/detect.js';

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
});

test('Codex CLI', () => {
  check('codex', { screen: '› Ask Codex', title: 'project' }, 'idle');
  check('codex', { screen: '› Ask Codex', title: '⠹ project' }, 'working');
  check('codex', { screen: '› Ask Codex', title: 'Action Required' }, 'waiting');
  check('codex', { screen: '• Working (12s • esc to interrupt)\n\n› Ask Codex' }, 'working');
  check('codex', { screen: 'Allow command?\n yes (y)' }, 'waiting');
});

test('Gemini CLI', () => {
  check('gemini', { screen: '> Type your message' }, 'idle');
  check('gemini', { screen: '⠏ Thinking (esc to cancel, 4s)' }, 'working');
  check('gemini', { screen: '│ Allow execution of: ls?\n│ ● 1. Yes, allow once\n (esc to cancel)' }, 'waiting');
});
