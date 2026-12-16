import { textWidth } from './render.js';

// Text boxes: moving through a line of text by characters and words.

/** Characters with their width. A tab counts as one space, and other control codes as nothing. */
export function characters(text) {
  const out = [];
  for (const ch of text) {
    const w = ch === '\t' ? 1 : textWidth(ch);
    if (w === 0 && out.length) out.at(-1)[0] += ch;
    else out.push([ch, w]);
  }
  return out;
}

/** The place one character before or after another. */
export function step(line, at, by) {
  let before = 0;
  for (const [ch] of characters(line)) {
    const after = before + ch.length;
    if (by > 0 ? after > at : after >= at) return by > 0 ? after : before;
    before = after;
  }
  return by > 0 ? line.length : before;
}

const WORD_PART = /^[\p{L}\p{N}_]/u;

/** The place one word before or after another: past what separates them, and then the word. */
export function wordStep(line, at, by) {
  const chars = characters(by > 0 ? line.slice(at) : line.slice(0, at)).map(([ch]) => ch);
  if (by < 0) chars.reverse();
  let i = 0;
  let length = 0;
  for (const inWord of [false, true]) {
    while (i < chars.length && WORD_PART.test(chars[i]) === inWord) length += chars[i++].length;
  }
  return at + by * length;
}

/** Text of one line with a cursor, `at`. */
export class Line {
  constructor(value) {
    this.value = value;
  }

  get value() {
    return this.text;
  }

  /** Replaces the text, and puts the cursor at the end. */
  set value(text) {
    this.text = text;
    this.at = text.length;
  }

  insert(text) {
    this.text = this.text.slice(0, this.at) + text + this.text.slice(this.at);
    this.at += text.length;
  }

  act({ do: what, by, dir }) {
    if (what !== 'move' && what !== 'erase') return;
    const { text, at } = this;
    let to = dir < 0 ? 0 : text.length;
    if (by === 'word') to = wordStep(text, at, dir);
    else if (by === 'char') to = step(text, at, dir);
    else if (by === 'row' || by === 'page') return;
    if (what === 'erase') this.text = text.slice(0, Math.min(at, to)) + text.slice(Math.max(at, to));
    this.at = what === 'erase' ? Math.min(at, to) : to;
  }
}
