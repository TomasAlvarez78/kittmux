import { usualKey } from './keys.js';
import { decodeMouse } from './mouse.js';

const PASTE_START = '\x1b[200~';
const PASTE_END = '\x1b[201~';
// CSI, SS3, OSC, Alt+key, or one character.
const TOKEN = /\x1b\[[0-?]*[ -/]*[@-~]|\x1bO[ -~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[^[\]O\x1b]|[^\x1b]/uy;
const ESC_DELAY = 30;

const NAMES = {
  '\r': 'enter', '\n': 'enter', '\t': 'tab', '\x1b': 'esc', '\x7f': 'backspace', '\b': 'backspace',
  '\x1b[A': 'up', '\x1b[B': 'down', '\x1b[C': 'right', '\x1b[D': 'left',
  '\x1bOA': 'up', '\x1bOB': 'down', '\x1bOC': 'right', '\x1bOD': 'left',
  '\x1b[5~': 'pageup', '\x1b[6~': 'pagedown', '\x1b[H': 'home', '\x1b[F': 'end',
  '\x03': 'ctrl+c', '\x15': 'ctrl+u',
};

/** A readable name for a key, or the character itself. */
export const keyName = (raw) => NAMES[raw] ?? raw;

/**
 * Splits terminal input into { type: 'key', raw, newline } (see usualKey), { type: 'paste', text },
 * { type: 'mouse', ... } (see decodeMouse) and { type: 'osc', data }. Sequences cut in half by a read are joined again.
 */
export class InputParser {
  #rest = '';
  #paste = null;
  #timer = null;

  constructor(onToken) {
    this.onToken = onToken;
  }

  push(data) {
    clearTimeout(this.#timer);
    let s = this.#rest + data;
    this.#rest = '';
    while (s) {
      if (this.#paste !== null) {
        const text = this.#paste + s;
        const end = text.indexOf(PASTE_END);
        if (end < 0) {
          this.#paste = text;
          return;
        }
        this.#paste = null;
        s = text.slice(end + PASTE_END.length);
        this.onToken({ type: 'paste', text: text.slice(0, end) });
        continue;
      }
      TOKEN.lastIndex = 0;
      const raw = TOKEN.exec(s)?.[0];
      if (!raw) {
        // Either the Esc key or the start of a longer sequence: wait briefly to find out.
        if (s.startsWith('\x1b\x1b')) {
          this.onToken({ type: 'key', raw: '\x1b' });
          s = s.slice(1);
          continue;
        }
        this.#rest = s;
        this.#timer = setTimeout(() => this.flush(), ESC_DELAY);
        return;
      }
      s = s.slice(raw.length);
      if (raw === PASTE_START) this.#paste = '';
      else if (raw.startsWith('\x1b]')) this.onToken({ type: 'osc', data: raw.slice(2).replace(/(\x07|\x1b\\)$/, '') });
      else if (raw.startsWith('\x1b[<')) {
        const mouse = decodeMouse(raw);
        if (mouse) this.onToken({ type: 'mouse', ...mouse });
      } else {
        const key = usualKey(raw);
        if (key) this.onToken({ type: 'key', ...key });
      }
    }
  }

  flush() {
    const raw = this.#rest;
    this.#rest = '';
    if (raw) this.onToken({ type: 'key', raw });
  }
}

/** Adapts a token to the modes the program in the pane has turned on. */
export function encode(token, modes) {
  if (token.type === 'paste') {
    return modes.bracketedPasteMode
      ? PASTE_START + token.text + PASTE_END
      : token.text.replace(/\r?\n/g, '\r');
  }
  const arrow = modes.applicationCursorKeysMode && /^\x1b\[([ABCDHF])$/.exec(token.raw);
  return arrow ? `\x1bO${arrow[1]}` : token.raw;
}
