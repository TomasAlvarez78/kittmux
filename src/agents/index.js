import { antigravityDaily, claudeDaily, copilotDaily } from './shared/activity.js';
import {
  antigravityHistory, claudeCurrent, claudeHistory, copilotCurrent, copilotHistory,
} from './shared/history.js';
import { antigravityPlans, claudePlans, copilotPlans } from './shared/plans.js';
import { antigravityTalk, claudeTalk, copilotTalk } from './shared/talk.js';
import { antigravityUsage, claudeUsage, copilotUsage } from './shared/usage.js';
import antigravity from './rules/antigravity.js';
import claude from './rules/claude.js';
import codex from './rules/codex.js';
import copilot from './rules/copilot.js';

// Beside herdr's rules: in a narrow pane, the box's border ends up inside this hint.
const GAP = '[\\s│]+';
const copilotWrapped = {
  id: 'wrapped_selection',
  state: 'blocked',
  priority: 300,
  region: 'whole_recent',
  regex: [new RegExp(`│.*\\benter${GAP}to${GAP}(?:select|confirm)[\\s│]*[·•,][\\s│]*esc${GAP}to${GAP}cancel\\b`, 'iu')],
};

/**
 * AI tools kittmux knows.
 *   start(id)             arguments for a new conversation
 *   resume(id, shared, exact)  arguments to continue one; `shared` means another pane has the
 *                         same tool and folder, so "latest conversation" would be ambiguous;
 *                         `exact` means `id` is surely the tool's own id for it
 *   talk(session)         where what was said in a conversation is, and how to read it (see talk.js)
 *   history()             its recent conversations (see history.js)
 *   current(pid, since, first)  the conversation a running one is in now, or null if it isn't known;
 *                         `first` is the one it was started with
 *   help, expects         let doctor confirm the installed version has those flags
 *   newline               what makes it add a line to the message instead of sending it
 *   plans(session)        finds its plans: { plans: [{ file, changed }], note }, newest first
 *   usage()               reads how much of its limits was used (see usage.js)
 *   daily(), unit         reads how much was used per day, and in what (see activity.js)
 */
export const agents = [
  {
    id: 'claude', name: 'Claude Code', short: 'Claude', command: 'claude', rules: claude,
    newline: '\n', talk: claudeTalk,
    start: (id) => ['--session-id', id],
    resume: (id) => ['--resume', id],
    current: claudeCurrent, history: claudeHistory,
    help: ['--help'], expects: ['--session-id', '--resume'],
    plans: claudePlans, usage: claudeUsage, daily: claudeDaily, unit: 'tokens',
  },
  {
    id: 'copilot', name: 'Copilot CLI', short: 'Copilot', command: 'copilot', rules: [...copilot, copilotWrapped],
    newline: '\n', talk: copilotTalk,
    start: (id) => ['--session-id', id],
    resume: (id) => ['--session-id', id],
    current: copilotCurrent, history: copilotHistory,
    help: ['--help'], expects: ['--session-id'],
    plans: copilotPlans, usage: copilotUsage, daily: copilotDaily, unit: 'credits',
  },
  {
    id: 'codex', name: 'Codex CLI', short: 'Codex', command: 'codex', rules: codex,
    newline: '\n',
    start: () => [],
    resume: (id, shared) => (shared ? ['resume'] : ['resume', '--last']),
    help: ['resume', '--help'], expects: ['--last'],
  },
  {
    id: 'agy', alias: 'gemini', name: 'Antigravity', short: 'Antigravity', command: 'agy', rules: antigravity,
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
  },
];

export const findAgent = (id) => agents.find((a) => a.id === id || (id && a.alias === id)) ?? null;
