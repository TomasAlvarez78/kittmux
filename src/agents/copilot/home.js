import os from 'node:os';
import path from 'node:path';

/** The folder where Copilot keeps its own files. */
export const copilotHome = () => process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
