import { claudeCurrent, claudeHistory } from './history.js';
import { claudePlans } from './plans.js';
import rules from './rules.js';
import { claudeSubagents } from './subagents.js';
import { claudeTalk } from './talk.js';
import { claudeDaily, claudeUsage } from './usage.js';

export const claude = {
  id: 'claude', name: 'Claude Code', short: 'Claude', command: 'claude', rules,
  newline: '\n', talk: claudeTalk, context: true,
  start: (id) => ['--session-id', id],
  resume: (id) => ['--resume', id],
  current: claudeCurrent, history: claudeHistory,
  help: ['--help'], expects: ['--session-id', '--resume'],
  plans: claudePlans, subagents: claudeSubagents, usage: claudeUsage, daily: claudeDaily, unit: 'tokens',
};
