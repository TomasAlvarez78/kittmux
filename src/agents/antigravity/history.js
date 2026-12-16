import fs from 'node:fs';
import path from 'node:path';
import { tidy } from '../../system/text.js';
import { CONVERSATION, MAX, isFolder } from '../shared/history.js';
import { parse, readFrom } from '../shared/logs.js';
import { antigravityHome } from './home.js';

/**
 * kittmux isn't told which conversation an Antigravity session is in, unless it was chosen from the
 * history (`exact`). Its own history says which was used last in a folder, since the session
 * started if it's a new one.
 */
export function antigravityConversation({ conversation, exact, cwd, since }) {
  if (exact) return conversation;
  const lines = readFrom(path.join(antigravityHome(), 'history.jsonl'), 0)?.data.toString().split('\n') ?? [];
  let id = null;
  for (let i = lines.length - 1; i >= 0 && !id; i--) {
    try {
      const entry = JSON.parse(lines[i]);
      if (entry.workspace === cwd && entry.timestamp >= since && /^[0-9a-f-]{36}$/.test(entry.conversationId)) id = entry.conversationId;
    } catch { /* Cut off, or still being written. */ }
  }
  return id;
}

export function antigravityHistory() {
  let lines = [];
  try {
    lines = fs.readFileSync(path.join(antigravityHome(), 'history.jsonl'), 'utf8').split('\n');
  } catch { /* Not used yet. */ }
  const found = new Map();
  for (const { conversationId: id, display, timestamp: time, workspace: cwd, type } of parse(lines, '"conversationId"')) {
    if (!CONVERSATION.test(id) || !Number.isFinite(time)) continue;
    const item = found.get(id) ?? { id, title: '', cwd, time, busy: false };
    if (type !== 'slash_command') item.title ||= tidy(display);
    item.time = Math.max(item.time, time);
    found.set(id, item);
  }
  return [...found.values()].sort((a, b) => b.time - a.time)
    .filter((c) => c.title && isFolder(c.cwd) && fs.existsSync(path.join(antigravityHome(), 'conversations', `${c.id}.db`))).slice(0, MAX);
}
