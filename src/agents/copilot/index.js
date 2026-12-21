import { copilotCurrent, copilotHistory } from './history.js';
import { copilotPlans } from './plans.js';
import rules from './rules.js';
import { copilotTalk } from './talk.js';
import { copilotDaily, copilotUsage } from './usage.js';

// Beside herdr's rules: in a narrow pane, the box's border ends up inside this hint.
const GAP = '[\\s│]+';
const copilotWrapped = {
  id: 'wrapped_selection',
  state: 'blocked',
  priority: 300,
  region: 'whole_recent',
  regex: [new RegExp(`│.*\\benter${GAP}to${GAP}(?:select|confirm)[\\s│]*[·•,][\\s│]*esc${GAP}to${GAP}cancel\\b`, 'iu')],
};

export const copilot = {
  id: 'copilot', name: 'Copilot CLI', short: 'Copilot', command: 'copilot', rules: [...rules, copilotWrapped],
  newline: '\n', talk: copilotTalk, context: true,
  start: (id) => ['--session-id', id],
  resume: (id) => ['--session-id', id],
  current: copilotCurrent, history: copilotHistory,
  help: ['--help'], expects: ['--session-id'],
  plans: copilotPlans, usage: copilotUsage, daily: copilotDaily, unit: 'credits',
};
