import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CONVERSATION = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * The conversation a running Claude is in now, or null. It changes with /resume and /clear.
 * Claude notes it in a file per process. `since` is when the process was started, because an
 * old process may have had the same number.
 */
export function claudeCurrent(pid, since) {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  try {
    const { pid: owner, sessionId, startedAt } = JSON.parse(fs.readFileSync(path.join(home, 'sessions', `${pid}.json`), 'utf8'));
    return owner === pid && startedAt >= since - 2000 && CONVERSATION.test(sessionId) ? sessionId : null;
  } catch {
    return null; // Not written yet, or another format.
  }
}
