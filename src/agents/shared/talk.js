import fs from 'node:fs';
import { readFrom } from './logs.js';

const MAX_READ = 64 * 1024 * 1024; // Of a log never read before.

/**
 * What was said in a session's conversation, read from its tool's log as it grows:
 * `title` (the tool's own, or '') and `prompts`, [{ text, time, answer }], the oldest first.
 * `context` is the percent of its context window the last request used, or null.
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
    this.context = null;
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

  /** Keeps how much of the window a request used. What isn't a count leaves the last one. */
  measure(used, size) {
    if (used > 0 && size > 0 && Number.isFinite(used) && Number.isFinite(size)) this.context = Math.round((used / size) * 100);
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
