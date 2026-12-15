import { antigravityPlans, claudePlans, copilotPlans } from '../plans.js';
import { antigravityUsage, claudeUsage, copilotUsage } from '../usage.js';
import antigravity from './rules/antigravity.js';
import claude from './rules/claude.js';
import codex from './rules/codex.js';
import copilot from './rules/copilot.js';

/**
 * AI tools kittmux knows.
 *   start(id)             arguments for a new conversation
 *   resume(id, shared)    arguments to continue one; `shared` means another pane has the
 *                         same tool and folder, so "latest conversation" would be ambiguous
 *   help, expects         let doctor confirm the installed version has those flags
 *   plans(session)        finds its plans: { plans: [{ file, changed }], note }, newest first
 *   usage()               reads how much was used (see usage.js)
 */
export const agents = [
  {
    id: 'claude', name: 'Claude Code', command: 'claude', rules: claude,
    start: (id) => ['--session-id', id],
    resume: (id) => ['--resume', id],
    help: ['--help'], expects: ['--session-id', '--resume'],
    plans: claudePlans, usage: claudeUsage,
  },
  {
    id: 'copilot', name: 'Copilot CLI', command: 'copilot', rules: copilot,
    start: (id) => ['--session-id', id],
    resume: (id) => ['--session-id', id],
    help: ['--help'], expects: ['--session-id'],
    plans: copilotPlans, usage: copilotUsage,
  },
  {
    id: 'codex', name: 'Codex CLI', command: 'codex', rules: codex,
    start: () => [],
    resume: (id, shared) => (shared ? ['resume'] : ['resume', '--last']),
    help: ['resume', '--help'], expects: ['--last'],
  },
  {
    id: 'agy', alias: 'gemini', name: 'Antigravity', command: 'agy', rules: antigravity,
    start: () => [],
    resume: (id, shared) => (shared ? [] : ['--continue']),
    sharedHint: 'Two Antigravity panes share this folder: type /resume to pick a conversation',
    help: ['--help'], expects: ['--continue'],
    plans: antigravityPlans, usage: antigravityUsage,
  },
];

export const findAgent = (id) => agents.find((a) => a.id === id || (id && a.alias === id)) ?? null;
