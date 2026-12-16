import os from 'node:os';
import path from 'node:path';

/** The folder where Antigravity keeps its own files. */
export const antigravityHome = () => path.join(os.homedir(), '.gemini', 'antigravity-cli');
