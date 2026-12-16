import fs from 'node:fs';
import path from 'node:path';
import { tidy } from '../../system/text.js';
import { CONVERSATION, newest } from '../shared/history.js';
import { ends, list, parse } from '../shared/logs.js';
import { claudeHome } from './home.js';

/**
 * The conversation a running Claude is in now, or null. It changes with /resume and /clear.
 * Claude notes it in a file per process. `since` is when the process was started, because an
 * old process may have had the same number.
 */
export function claudeCurrent(pid, since) {
  try {
    const { pid: owner, sessionId, startedAt } = JSON.parse(fs.readFileSync(path.join(claudeHome(), 'sessions', `${pid}.json`), 'utf8'));
    return owner === pid && startedAt >= since - 2000 && CONVERSATION.test(sessionId) ? sessionId : null;
  } catch {
    return null; // Not written yet, or another format.
  }
}

/** What the user wrote first in a Claude conversation. */
function firstPrompt(head) {
  for (const { type, isMeta, message } of parse(head, '"user"')) {
    if (type !== 'user' || isMeta) continue;
    const { content } = message ?? {};
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.find((c) => c?.type === 'text')?.text : '';
    if (tidy(text) && !text.trimStart().startsWith('<')) return text;
  }
  return '';
}

export function claudeHistory() {
  const projects = path.join(claudeHome(), 'projects');
  const open = new Set(list(path.join(claudeHome(), 'sessions')).filter((n) => /^\d+\.json$/.test(n)).flatMap((n) => {
    try {
      const { pid, sessionId } = JSON.parse(fs.readFileSync(path.join(claudeHome(), 'sessions', n), 'utf8'));
      process.kill(pid, 0); // Throws if it's not running any more.
      return [sessionId];
    } catch {
      return [];
    }
  }));
  const files = list(projects).flatMap((p) => list(path.join(projects, p))
    .filter((n) => n.endsWith('.jsonl')).map((n) => path.join(projects, p, n)));
  return newest(files, (file) => {
    const { head, tail } = ends(file);
    const id = path.basename(file, '.jsonl');
    const project = path.basename(path.dirname(file));
    const places = parse(head, '"cwd"');
    if (places.some((o) => String(o.entrypoint).startsWith('sdk'))) return null; // Run by a program.
    // Claude finds a conversation only from the folder it started in.
    const cwd = places.find((o) => typeof o.cwd === 'string' && o.cwd.replace(/[^a-zA-Z0-9]/g, '-') === project)?.cwd;
    const titles = parse(tail, '-title"');
    const title = titles.findLast((o) => o.customTitle)?.customTitle ?? titles.findLast((o) => o.aiTitle)?.aiTitle;
    return { id, cwd, title: tidy(title) || tidy(firstPrompt(head)), busy: open.has(id) };
  });
}
