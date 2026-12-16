import fs from 'node:fs';
import path from 'node:path';
import { tidy } from '../../system/text.js';
import { CONVERSATION, newest } from '../shared/history.js';
import { ends, list, parse, readFrom } from '../shared/logs.js';
import { copilotHome } from './home.js';

// The log of each running Copilot, by the conversation it was started with.
const copilotLogs = new Map();

/**
 * The conversation a running Copilot is in now, or null. It changes with /resume, /clear and /new.
 * Each Copilot has a log, which notes every conversation it shows (undocumented). Its log is the
 * one that starts with conversation `first`: on Windows the process number may be another one's.
 */
export function copilotCurrent(pid, since, first) {
  const logs = path.join(copilotHome(), 'logs');
  let log = copilotLogs.get(first);
  if (log?.since !== since) copilotLogs.set(first, log = { since, file: null, read: new Map(), others: new Set(), id: null });
  const files = log.file ? [log.file] : list(logs).filter((n) => Number(/^process-(\d+)-\d+\.log$/.exec(n)?.[1]) >= since - 2000 && !log.others.has(n));
  for (const name of files) {
    const from = log.read.get(name) ?? 0;
    const added = readFrom(path.join(logs, name), from);
    if (!added) continue;
    // Only whole lines count; the last one may still be being written.
    const end = added.data.lastIndexOf(10) + 1;
    log.read.set(name, added.size - added.data.length + end);
    for (const [, id] of added.data.toString('utf8', 0, end).matchAll(/^\S+ \[INFO\] Registering foreground session: (\S+)\r?$/gm)) {
      if (!CONVERSATION.test(id)) continue;
      if (!log.file && id !== first) {
        log.others.add(name); // Another Copilot's, even if it shows this conversation later.
        break;
      }
      log.file = name;
      log.id = id;
    }
    if (log.file) break;
  }
  return log.id;
}

/** A value of Copilot's workspace.yaml, which only has simple ones. */
export function yamlValue(yaml, key) {
  const text = new RegExp(`^${key}: *(.+?) *$`, 'm').exec(yaml)?.[1] ?? '';
  if (text.startsWith('"')) return JSON.parse(text);
  return text.startsWith('\'') ? text.slice(1, -1).replaceAll('\'\'', '\'') : text;
}

export function copilotHistory() {
  const sessions = path.join(copilotHome(), 'session-state');
  return newest(list(sessions).map((n) => path.join(sessions, n, 'events.jsonl')), (file) => {
    const folder = path.dirname(file);
    const about = fs.readFileSync(path.join(folder, 'workspace.yaml'), 'utf8');
    const value = (key) => yamlValue(about, key);
    const asked = parse(ends(file).head, '"user.message"').find((o) => o.type === 'user.message')?.data?.content;
    if (!asked) return null; // Nothing was said in it.
    return { id: path.basename(folder), cwd: value('cwd'), title: tidy(value('name')) || tidy(asked) };
  });
}
