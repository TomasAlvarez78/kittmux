import fs from 'node:fs';
import path from 'node:path';
import { claudeProject } from './home.js';

const MAX_META = 64 * 1024; // A note about a subagent is a few hundred bytes. A bigger one isn't that.
const QUIET = 10 * 60_000; // An unfinished subagent that wrote nothing for this long has stopped without saying so.

// What was read of each note, by file, so a note is read again only when it changes.
const notes = new Map();

function readNote(file) {
  let info;
  try {
    info = fs.statSync(file);
  } catch {
    return null;
  }
  const stamp = `${info.mtimeMs} ${info.size}`;
  const seen = notes.get(file);
  if (seen?.stamp === stamp) return seen.note;
  let note = null;
  try {
    if (info.isFile() && info.size <= MAX_META) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data && typeof data.agentType === 'string') {
        note = { type: data.agentType, description: typeof data.description === 'string' ? data.description : '', finished: data.finished === true };
      }
    }
  } catch { /* Not a note we understand. */ }
  notes.set(file, { stamp, note });
  return note;
}

/**
 * The subagents of a Claude conversation, newest first: { agents: [{ id, type, description, status, changed }] }.
 * Claude keeps a short note on each, next to its conversation. Only the note and when the conversation last changed
 * are read, never the conversation itself. `status` is 'running', 'done' or 'stopped'.
 */
export function claudeSubagents({ conversation, cwd }, now = Date.now()) {
  const folder = path.join(claudeProject(cwd), conversation, 'subagents');
  let names;
  try {
    names = fs.readdirSync(folder);
  } catch (error) {
    return { agents: [], error: error.code === 'ENOENT' ? '' : 'Claude\'s subagents can\'t be read' };
  }
  const agents = [];
  for (const name of names) {
    const id = name.match(/^agent-([\w-]+)\.meta\.json$/)?.[1];
    if (!id) continue;
    const note = readNote(path.join(folder, name));
    if (!note) continue;
    const changed = fs.statSync(path.join(folder, `agent-${id}.jsonl`), { throwIfNoEntry: false })?.mtimeMs
      ?? fs.statSync(path.join(folder, name), { throwIfNoEntry: false })?.mtimeMs ?? 0;
    const status = note.finished ? 'done' : now - changed > QUIET ? 'stopped' : 'running';
    agents.push({ id, type: note.type, description: note.description, status, changed });
  }
  agents.sort((a, b) => b.changed - a.changed);
  return { agents, error: '' };
}
