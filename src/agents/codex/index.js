import rules from './rules.js';

export const codex = {
  id: 'codex', name: 'Codex CLI', short: 'Codex', command: 'codex', rules,
  newline: '\n',
  start: () => [],
  resume: (id, shared) => (shared ? ['resume'] : ['resume', '--last']),
  help: ['resume', '--help'], expects: ['--last'],
};
