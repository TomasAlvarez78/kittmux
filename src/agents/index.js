import claude from './rules/claude.js';
import codex from './rules/codex.js';
import copilot from './rules/copilot.js';
import gemini from './rules/gemini.js';

/**
 * AI tools kittmux knows.
 *   start(id)             arguments for a new conversation
 *   resume(id, shared)    arguments to continue one; `shared` means another pane has the
 *                         same tool and folder, so "latest conversation" would be ambiguous
 *   help, expects         let doctor confirm the installed version has those flags
 */
export const agents = [
  {
    id: 'claude', name: 'Claude Code', command: 'claude', rules: claude,
    start: (id) => ['--session-id', id],
    resume: (id) => ['--resume', id],
    help: ['--help'], expects: ['--session-id', '--resume'],
  },
  {
    id: 'copilot', name: 'Copilot CLI', command: 'copilot', rules: copilot,
    start: (id) => ['--session-id', id],
    resume: (id) => ['--session-id', id],
    help: ['--help'], expects: ['--session-id'],
  },
  {
    id: 'codex', name: 'Codex CLI', command: 'codex', rules: codex,
    start: () => [],
    resume: (id, shared) => (shared ? ['resume'] : ['resume', '--last']),
    help: ['resume', '--help'], expects: ['--last'],
  },
  {
    id: 'gemini', name: 'Gemini CLI', command: 'gemini', rules: gemini,
    start: () => [],
    resume: (id, shared) => (shared ? [] : ['--resume']),
    sharedHint: 'Two Gemini panes share this folder: type /resume to pick a conversation',
    help: ['--help'], expects: ['--resume'],
  },
];

export const findAgent = (id) => agents.find((a) => a.id === id) ?? null;
