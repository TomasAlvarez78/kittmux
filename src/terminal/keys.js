import { commandKey } from './editing-keys.js';

/*
 * Terminals with the kitty keyboard protocol can tell Ctrl+Enter and Shift+Enter from Enter, but
 * they also send other keys in a new way. Programs in the panes know only the usual one, so
 * everything is converted back here.
 * https://sw.kovidgoyal.net/kitty/keyboard-protocol
 */

// 1 tells keys apart, and 4 adds what each gives with Shift. Each screen of the terminal has its
// own setting, so it's turned on after entering the alternate one and off before leaving it.
export const KEYS_ON = '\x1b[>5u';
export const KEYS_OFF = '\x1b[<u';

const SHIFT = 1;
const ALT = 2;
const CTRL = 4;
const CMD = 8;
const LOCKS = 64 | 128; // Caps Lock and Num Lock.

// Codes of the numeric keypad's keys.
const KEYPAD = { 57427: '\x1b[E' };
['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '/', '*', '-', '+', '\r', '=', ',',
  '\x1b[D', '\x1b[C', '\x1b[A', '\x1b[B', '\x1b[5~', '\x1b[6~', '\x1b[H', '\x1b[F', '\x1b[2~', '\x1b[3~',
].forEach((key, i) => { KEYPAD[57399 + i] = key; });

const CONTROL = {
  ' ': '\0', '@': '\0', '2': '\0', '[': '\x1b', '3': '\x1b', '\\': '\x1c', '4': '\x1c', ']': '\x1d', '5': '\x1d',
  '^': '\x1e', '~': '\x1e', '6': '\x1e', '_': '\x1f', '/': '\x1f', '7': '\x1f', '?': '\x7f', '8': '\x7f',
};

/** What Ctrl and a character send, or null. */
const control = (ch) => (/^[a-z]$/i.test(ch) ? String.fromCharCode(ch.toUpperCase().charCodeAt(0) & 0x1f) : CONTROL[ch] ?? null);

const character = (code) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '');

/** Adds modifiers to the code of an arrow, Home or a similar key. */
function modified(sequence, mods) {
  if (!mods) return sequence;
  const [, number, end] = /^\x1b\[(\d*)(.)$/.exec(sequence);
  return `\x1b[${number || 1};${mods + 1}${end}`;
}

/** A key given by its code, as { raw, newline }, or null if programs never got anything for it. */
function fromCode(code, shifted, base, mods) {
  const held = mods & ~LOCKS;
  const alt = held & ALT ? '\x1b' : '';
  const key = KEYPAD[code] ?? character(code);
  if (key.length > 1 && key.startsWith('\x1b')) return { raw: modified(key, held) };
  if (held === CMD || held === (CMD | SHIFT)) {
    // Programs have no code for these, so only the meaning is passed on.
    const edit = commandKey(control(key) || key === '\x7f' ? key : character(base) || key, (held & SHIFT) > 0);
    return edit && { raw: '', edit };
  }
  if (held > (SHIFT | ALT | CTRL)) return null; // The Windows key and the like.
  if (key === '\r') {
    // Alt+Enter has always been a key of its own.
    return !alt && held ? { raw: '\r', newline: true } : { raw: `${alt}\r` };
  }
  if (key === '\t') return { raw: alt + (held & SHIFT ? '\x1b[Z' : '\t') };
  if (key === '\x7f') return { raw: alt + (held & CTRL ? '\b' : '\x7f'), ...(held & CTRL && { edit: { do: 'erase', by: 'word', dir: -1 } }) };
  if (key === '\x1b') return { raw: `${alt}\x1b` };
  if (!key || /\p{Co}/u.test(key)) return null; // Shift by itself, volume keys and the like.
  const upper = shifted ? character(shifted) : key.toUpperCase().length === key.length ? key.toUpperCase() : key;
  const typed = held & SHIFT ? upper : key;
  if (!(held & CTRL)) return { raw: alt + typed };
  // In other alphabets, Ctrl+C is the key where C is.
  return { raw: alt + (control(typed) ?? control(key) ?? (base ? control(character(base)) : null) ?? typed) };
}

/**
 * Converts a key to what programs expect. Returns { raw }, with `newline` for Ctrl+Enter and
 * Shift+Enter, and `edit` for an action its code doesn't tell (see editing.js), or null to ignore it.
 */
export function usualKey(raw) {
  let m = /^\x1b\[(\d+)(?::(\d*))?(?::(\d*))?(?:;(\d*)(?::(\d+))?)?(?:;[\d:]*)?u$/.exec(raw);
  if (m) {
    const [, code, shifted, base, mods, event] = m;
    return event === '3' ? null : fromCode(Number(code), Number(shifted ?? 0), Number(base ?? 0), Math.max(0, Number(mods || 1) - 1));
  }
  // The way xterm does it. Some terminals use it for Shift+Enter without being asked.
  m = /^\x1b\[27;(\d+);(\d+)~$/.exec(raw);
  if (m) return fromCode(Number(m[2]), 0, 0, Math.max(0, Number(m[1]) - 1));
  // Arrows, Home, F1 and so on are almost as usual, but may include Caps Lock and Num Lock.
  m = /^\x1b\[(\d*)(?:;(\d+)(?::(\d+))?)?([A-HPQS~])$/.exec(raw);
  if (!m) return { raw };
  const [, number, sent, event, end] = m;
  if (event === '3') return null;
  const mods = Math.max(0, Number(sent || 1) - 1) & ~LOCKS;
  if (end === '~' && number === '13') return { raw: mods ? `\x1b[1;${mods + 1}R` : '\x1bOR' }; // F3
  if (/[PQS]/.test(end)) return { raw: mods ? `\x1b[1;${mods + 1}${end}` : `\x1bO${end}` };
  if (sent === undefined) return { raw };
  return { raw: modified(`\x1b[${end === '~' ? number : ''}${end}`, mods) };
}
