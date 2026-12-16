import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFrom } from './plans.js';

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

// The log of each running Copilot, by the conversation it was started with.
const copilotLogs = new Map();

/**
 * The conversation a running Copilot is in now, or null. It changes with /resume, /clear and /new.
 * Each Copilot has a log, which notes every conversation it shows (undocumented). Its log is the
 * one that starts with conversation `first`: on Windows the process number may be another one's.
 */
export function copilotCurrent(pid, since, first) {
  const logs = path.join(process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot'), 'logs');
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

/*
 * Recent conversations of each tool, to resume them. Every reader returns
 * [{ id, title, cwd, time, busy }], newest first. They are read when the list is opened and
 * never saved. `busy` means it's open in some window right now.
 */

const PART = 64 * 1024;
const MAX = 50;

/** The whole lines at the start and end of a file, which may be very long. */
function ends(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const { size } = fs.fstatSync(fd);
    const read = (start, length) => {
      const data = Buffer.alloc(length);
      return data.toString('utf8', 0, fs.readSync(fd, data, 0, length, start));
    };
    if (size <= PART * 2) {
      const all = read(0, size).split('\n');
      return { head: all, tail: all };
    }
    return { head: read(0, PART).split('\n').slice(0, -1), tail: read(size - PART, PART).split('\n').slice(1) };
  } finally {
    fs.closeSync(fd);
  }
}

/** Parses the lines that mention something, skipping damaged ones. */
const parse = (lines, mention) => lines.filter((l) => l.includes(mention)).flatMap((l) => {
  try {
    return [JSON.parse(l) ?? {}];
  } catch {
    return [];
  }
});

const list = (folder) => {
  try {
    return fs.readdirSync(folder);
  } catch {
    return []; // Not used yet.
  }
};

/** One line of plain text for a title. */
export const tidy = (text) => (typeof text === 'string' ? text.slice(0, 500).replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, 200) : '');

const isFolder = (folder) => typeof folder === 'string' && path.isAbsolute(folder)
  && fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() === true;

/** Goes through files from the newest, until there are enough conversations. */
function newest(files, read) {
  const dated = files.flatMap((file) => {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    return stat?.isFile() ? [{ file, time: stat.mtimeMs }] : [];
  }).sort((a, b) => b.time - a.time);
  const found = [];
  for (const { file, time } of dated) {
    if (found.length === MAX) break;
    try {
      const item = read(file);
      if (item && CONVERSATION.test(item.id) && item.title && isFolder(item.cwd)) found.push({ time, busy: false, ...item });
    } catch { /* Damaged, or just deleted. */ }
  }
  return found;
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
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const projects = path.join(home, 'projects');
  const open = new Set(list(path.join(home, 'sessions')).filter((n) => /^\d+\.json$/.test(n)).flatMap((n) => {
    try {
      const { pid, sessionId } = JSON.parse(fs.readFileSync(path.join(home, 'sessions', n), 'utf8'));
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

/** A value of Copilot's workspace.yaml, which only has simple ones. */
export function yamlValue(yaml, key) {
  const text = new RegExp(`^${key}: *(.+?) *$`, 'm').exec(yaml)?.[1] ?? '';
  if (text.startsWith('"')) return JSON.parse(text);
  return text.startsWith('\'') ? text.slice(1, -1).replaceAll('\'\'', '\'') : text;
}

export function copilotHistory() {
  const home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  const sessions = path.join(home, 'session-state');
  return newest(list(sessions).map((n) => path.join(sessions, n, 'events.jsonl')), (file) => {
    const folder = path.dirname(file);
    const about = fs.readFileSync(path.join(folder, 'workspace.yaml'), 'utf8');
    const value = (key) => yamlValue(about, key);
    const asked = parse(ends(file).head, '"user.message"').find((o) => o.type === 'user.message')?.data?.content;
    if (!asked) return null; // Nothing was said in it.
    return { id: path.basename(folder), cwd: value('cwd'), title: tidy(value('name')) || tidy(asked) };
  });
}

export function antigravityHistory() {
  const home = path.join(os.homedir(), '.gemini', 'antigravity-cli');
  let lines = [];
  try {
    lines = fs.readFileSync(path.join(home, 'history.jsonl'), 'utf8').split('\n');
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
    .filter((c) => c.title && isFolder(c.cwd) && fs.existsSync(path.join(home, 'conversations', `${c.id}.db`))).slice(0, MAX);
}
