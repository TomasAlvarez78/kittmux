/** AI tools kittmux knows. `help` and `expects` let doctor confirm the resume flags. */
export const agents = [
  { id: 'claude', name: 'Claude Code', command: 'claude', help: ['--help'], expects: ['--session-id', '--resume'] },
  { id: 'copilot', name: 'Copilot CLI', command: 'copilot', help: ['--help'], expects: ['--session-id'] },
  { id: 'codex', name: 'Codex CLI', command: 'codex', help: ['resume', '--help'], expects: ['--last'] },
  { id: 'gemini', name: 'Gemini CLI', command: 'gemini', help: ['--help'], expects: ['--resume'] },
];
