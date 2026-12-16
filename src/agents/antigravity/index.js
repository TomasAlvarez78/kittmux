import { antigravityHistory } from './history.js';
import { antigravityPlans } from './plans.js';
import rules from './rules.js';
import { antigravityTalk } from './talk.js';
import { antigravityDaily, antigravityUsage } from './usage.js';

export const antigravity = {
  id: 'agy', alias: 'gemini', name: 'Antigravity', short: 'Antigravity', command: 'agy', rules,
  newline: '\n', talk: antigravityTalk,
  start: () => [],
  resume: (id, shared, exact) => {
    if (exact) return ['--conversation', id];
    return shared ? [] : ['--continue'];
  },
  history: antigravityHistory,
  sharedHint: 'Two Antigravity panes share this folder: type /resume to pick a conversation',
  help: ['--help'], expects: ['--continue'],
  plans: antigravityPlans, usage: antigravityUsage, daily: antigravityDaily, unit: 'tokens',
};
