import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_READ = 4 * 1024 * 1024; // How much of the end of a long log is searched.

/** The text of a file from a position on, skipping what's more than `most` from the end. */
export function readFrom(file, position, most = MAX_READ) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(fd);
    const start = Math.max(position <= size ? position : 0, size - most);
    const data = Buffer.alloc(Math.max(0, size - start));
    fs.readSync(fd, data, 0, data.length, start);
    return { text: data.toString('utf8'), size };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** The Markdown files in a folder whose name passes a test, newest first, as [{ file, changed }]. */
function markdownIn(folder, test) {
  let names;
  try {
    names = fs.readdirSync(folder);
  } catch {
    return [];
  }
  return names.filter((n) => n.endsWith('.md') && test(n)).flatMap((n) => look(path.join(folder, n)))
    .sort((a, b) => b.changed - a.changed);
}

function look(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size ? [{ file, changed: stat.mtimeMs }] : [];
  } catch {
    return [];
  }
}

// Where each Claude transcript was read up to, and the plan it mentioned last.
const transcripts = new Map();

/** Claude names a plan after its conversation. Other names are looked up in the transcript. */
export function claudePlans({ conversation, cwd }) {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const plans = markdownIn(path.join(home, 'plans'), (n) => n.includes(conversation));
  if (plans.length) return { plans };
  const transcript = path.join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${conversation}.jsonl`);
  const seen = transcripts.get(transcript) ?? { size: 0, file: null };
  const added = readFrom(transcript, seen.size);
  if (added) {
    // Only whole lines count; the last one may still be being written.
    const end = added.text.lastIndexOf('\n') + 1;
    for (const [, name] of added.text.slice(0, end).matchAll(/"planFilePath":("(?:[^"\\]|\\.)*")/g)) {
      try {
        const file = JSON.parse(name);
        if (path.isAbsolute(file) && file.endsWith('.md')) seen.file = file;
      } catch { /* Not a path after all. */ }
    }
    seen.size = added.size - Buffer.byteLength(added.text.slice(end));
    transcripts.set(transcript, seen);
  }
  return { plans: seen.file ? look(seen.file) : [] };
}

/** Copilot keeps one plan in each session's folder. */
export function copilotPlans({ conversation }) {
  const home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  return { plans: look(path.join(home, 'session-state', conversation, 'plan.md')) };
}

/**
 * kittmux isn't told which conversation an Antigravity session is in, unless it was chosen from the
 * history (`exact`). Its own history says which was used last in a folder, since the session
 * started if it's a new one.
 */
export function antigravityConversation({ conversation, exact, cwd, since }) {
  if (exact) return conversation;
  const home = path.join(os.homedir(), '.gemini', 'antigravity-cli');
  const lines = readFrom(path.join(home, 'history.jsonl'), 0)?.text.split('\n') ?? [];
  let id = null;
  for (let i = lines.length - 1; i >= 0 && !id; i--) {
    try {
      const entry = JSON.parse(lines[i]);
      if (entry.workspace === cwd && entry.timestamp >= since && /^[0-9a-f-]{36}$/.test(entry.conversationId)) id = entry.conversationId;
    } catch { /* Cut off, or still being written. */ }
  }
  return id;
}

/** Antigravity keeps plans by conversation. */
export function antigravityPlans(session) {
  const id = antigravityConversation(session);
  const home = path.join(os.homedir(), '.gemini', 'antigravity-cli');
  return {
    plans: id ? markdownIn(path.join(home, 'brain', id), (n) => /plan/i.test(n)) : [],
    note: session.shared && !session.exact && id ? 'Two Antigravity sessions share this folder, so this is the one used last' : '',
  };
}
