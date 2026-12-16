import os from 'node:os';
import path from 'node:path';

/** The folder where Claude Code keeps its own files. */
export const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

/** The folder with the conversations that started in a folder. */
export const claudeProject = (cwd) => path.join(claudeHome(), 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
