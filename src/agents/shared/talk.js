import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tidy } from '../../system/text.js';
import { yamlValue } from './history.js';
import { antigravityConversation, readFrom } from './plans.js';

const MAX_READ = 64 * 1024 * 1024; // Of a log never read before.

/**
 * What was said in a session's conversation, read from its tool's log as it grows:
 * `title` (the tool's own, or '') and `prompts`, [{ text, time, answer }], the oldest first.
 * Kept in memory only.
 */
export class Talk {
  #source = null;
  #size = 0; // How big the log was.
  #read = 0; // How much of it was read, up to a whole line.

  constructor() {
    this.#reset();
  }

  #reset() {
    this.title = '';
    this.named = ''; // A title the user gave it in the tool.
    this.prompts = [];
    this.hasAnswers = true;
    this.#size = 0;
    this.#read = 0;
  }

  /** Looks for news in a conversation, as { agent, conversation, exact, cwd, since }. Returns whether there were any. */
  refresh(session) {
    const source = session.conversation ? session.agent?.talk?.(session) ?? null : null;
    const another = `${source?.file} ${source?.id}` !== `${this.#source?.file} ${this.#source?.id}`;
    this.#source = source;
    if (another) this.#reset();
    if (!source) return another;
    this.hasAnswers = source.hasAnswers !== false;
    let size = 0;
    try {
      ({ size } = fs.statSync(source.file));
    } catch { /* Nothing written yet, or it can't be read. */ }
    if (size === this.#size) return another;
    if (size < this.#size) this.#reset(); // It was written again.
    const added = readFrom(source.file, this.#read, MAX_READ);
    if (!added) return another;
    // Only whole lines count; the last one may still be being written.
    const end = added.data.lastIndexOf(10) + 1;
    for (const line of added.data.toString('utf8', 0, end).split('\n')) {
      if (!source.mentions.test(line)) continue;
      try {
        source.read(JSON.parse(line), this);
      } catch { /* Damaged, or another format. */ }
    }
    this.#size = added.size;
    this.#read = added.size - added.data.length + end;
    return another || end > 0;
  }

  ask(text, time) {
    if (typeof text === 'string' && text.trim()) this.prompts.push({ text: text.trim(), time: Number(time) || 0, answer: '' });
  }

  /** Adds to the answer of the last prompt. `same` continues the paragraph. */
  say(text, same = false) {
    const last = this.prompts.at(-1);
    if (!last || typeof text !== 'string' || !text) return;
    if (!same) last.answer = last.answer.trimEnd();
    last.answer += `${last.answer && !same ? '\n\n' : ''}${same ? text : text.trimStart()}`;
  }
}

const textOf = (content) => {
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => c.text).join('\n\n') : '';
};

export function claudeTalk({ conversation, cwd }) {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return {
    id: conversation,
    file: path.join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${conversation}.jsonl`),
    mentions: /"type":"(?:user|assistant|ai-title|custom-title)"/,
    read(o, talk) {
      if (o.type === 'custom-title') talk.named = talk.title = tidy(o.customTitle);
      else if (o.type === 'ai-title') talk.title = talk.named || tidy(o.aiTitle);
      else if (o.isSidechain) return; // Work of a helper.
      else if (o.type === 'assistant') talk.say(textOf(o.message?.content));
      else if (o.type === 'user' && !o.isMeta && !o.isCompactSummary) {
        const { content } = o.message ?? {};
        if (Array.isArray(content) && content.some((c) => c?.type === 'tool_result')) return;
        const text = textOf(content);
        // Newer versions say who wrote it. Otherwise, these are notes of Claude's own.
        if (o.origin ? o.origin.kind === 'human' : !/^\s*(<|\[Request interrupted)/.test(text)) talk.ask(text, Date.parse(o.timestamp));
      }
    },
  };
}

export function copilotTalk({ conversation }) {
  const home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  const folder = path.join(home, 'session-state', conversation);
  return {
    id: conversation,
    file: path.join(folder, 'events.jsonl'),
    mentions: /"(?:user|assistant)\.message"/,
    read({ type, data, timestamp }, talk) {
      if (type === 'user.message') talk.ask(data.content, Date.parse(timestamp));
      else if (type === 'assistant.message') talk.say(data.content, data.chunkIndex > 0);
      try {
        talk.title = tidy(yamlValue(fs.readFileSync(path.join(folder, 'workspace.yaml'), 'utf8'), 'name'));
      } catch { /* Not named yet. */ }
    },
  };
}

/** Antigravity's history has only what the user wrote. */
export function antigravityTalk(session) {
  const id = antigravityConversation(session);
  return id && {
    id,
    file: path.join(os.homedir(), '.gemini', 'antigravity-cli', 'history.jsonl'),
    hasAnswers: false,
    mentions: new RegExp(id),
    read(o, talk) {
      if (o.conversationId === id && o.type !== 'slash_command') talk.ask(o.display, o.timestamp);
    },
  };
}
