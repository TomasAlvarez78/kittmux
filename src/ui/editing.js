import { textWidth } from './render.js';

/*
 * What editing keys do, whether they reach a text box of kittmux, an AI tool or a shell.
 * An action is { do, by, dir, select }: `do` is move or erase (or all, undo, redo, cut, copy),
 * `by` is char, word, line, row, page or text, and `dir` is -1 back or 1 forward.
 */

const SHIFT = 1;
const WORD = 2 | 4; // Alt (Option) on a Mac, Ctrl elsewhere. Both work everywhere.
const CTRL = 4;
const CMD = 8;

const move = (by, dir, select = false) => ({ do: 'move', by, dir, select });
const erase = (by, dir) => ({ do: 'erase', by, dir });

const SIMPLE = {
  '\x1bb': move('word', -1), '\x1bf': move('word', 1), '\x1bd': erase('word', 1),
  '\x1b\x7f': erase('word', -1), '\x1b\b': erase('word', -1), '\x17': erase('word', -1),
  '\x01': move('line', -1), '\x05': move('line', 1), '\x15': erase('line', -1), '\x0b': erase('line', 1),
  '\x7f': erase('char', -1), '\b': erase('char', -1),
  '\x1a': { do: 'undo' }, '\x19': { do: 'redo' }, '\x18': { do: 'cut' }, '\x03': { do: 'copy' },
};
const ENDS = { A: [-1, 'row'], B: [1, 'row'], C: [1, 'char'], D: [-1, 'char'], H: [-1, 'line'], F: [1, 'line'] };

/** The action of a key token, or null. */
export function editAction({ type, raw, edit }) {
  if (type !== 'key') return null;
  if (edit) return edit;
  if (SIMPLE[raw]) return SIMPLE[raw];
  const m = /^\x1b(?:O|\[(?:(\d+)(?:;(\d+))?)?)([A-DFH~])$/.exec(raw);
  if (!m) return null;
  const [, number, sent = 1, end] = m;
  const mods = Number(sent) - 1;
  const select = (mods & SHIFT) > 0;
  const by = mods & CMD ? 'line' : mods & WORD ? 'word' : 'char';
  if (end === '~') {
    if (number === '3') return erase(by, 1);
    if (number === '5' || number === '6') return move('page', number === '5' ? -1 : 1, select);
    if (number === '1' || number === '7') return move('line', -1, select);
    return number === '4' || number === '8' ? move('line', 1, select) : null;
  }
  const [dir, plain] = ENDS[end];
  if (plain === 'char') return move(by, dir, select);
  if (plain === 'line') return move(mods & CTRL ? 'text' : 'line', dir, select);
  return move(mods & (CMD | CTRL) ? 'text' : 'row', dir, select);
}

/** What Cmd with Backspace or a letter does. They have no code that programs know. */
export function commandKey(key, shift) {
  if (key === '\x7f') return erase('line', -1);
  const action = { a: 'all', z: shift ? 'redo' : 'undo', x: 'cut', c: 'copy' }[key.toLowerCase()];
  return action ? { do: action } : null;
}

const READLINE = {
  'move word -1': '\x1bb', 'move word 1': '\x1bf', 'move line -1': '\x01', 'move line 1': '\x05',
  'erase word -1': '\x1b\x7f', 'erase word 1': '\x1bd', 'erase line -1': '\x15', 'erase line 1': '\x0b',
};
// In Copilot, Ctrl+E at the end of the line also opens a menu.
const TOOL = { ...READLINE, 'move line -1': '\x1b[H', 'move line 1': '\x1b[F' };
// PowerShell has its own.
const POWERSHELL = {
  'move word -1': '\x1b[1;5D', 'move word 1': '\x1b[1;5C', 'move line -1': '\x1b[H', 'move line 1': '\x1b[F',
  'erase word -1': '\b', 'erase word 1': '\x1b[3;5~', 'erase line -1': '\x1b[1;5H', 'erase line 1': '\x1b[1;5F',
};

/**
 * The key a program that reads a line of text knows for what the user pressed, or null to send
 * it as it is. Checked with Claude Code, Copilot and Antigravity. `shell` is for a shell, and
 * `powershell` for one on Windows.
 */
export function lineKey(token, { shell = false, powershell = false } = {}) {
  const raw = token.type === 'key' ? token.raw : '';
  // Control letters are the program's own, and plain keys need nothing.
  const modified = token.edit || /^\x1b(?:\[\d+;\d+[CDHF~]$|[\x7f\b])/.test(raw);
  const action = modified && editAction(token);
  if (!action) return null;
  if (powershell && action.select) return null; // It can select.
  if (action.do === 'move' && action.by === 'char') return action.dir < 0 ? '\x1b[D' : '\x1b[C';
  return (powershell ? POWERSHELL : shell ? READLINE : TOOL)[`${action.do} ${action.by} ${action.dir}`] ?? null;
}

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
