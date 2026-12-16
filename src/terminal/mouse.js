// Report clicks, drags and the wheel, in the format without a size limit.
export const MOUSE_ON = '\x1b[?1002h\x1b[?1006h';
export const MOUSE_OFF = '\x1b[?1002l\x1b[?1006l';

const ALT = 8;
const MOTION = 32;
const WHEEL = 64;

/** Reads a mouse report into { kind, button, x, y, alt, code }, or null. Positions start at 0. */
export function decodeMouse(raw) {
  const m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/.exec(raw);
  if (!m) return null;
  const code = Number(m[1]);
  let button = code & 3;
  let kind = m[4] === 'm' ? 'release' : code & MOTION ? 'drag' : 'press';
  if (code & WHEEL) {
    if (button > 1) return null; // Sideways scrolling isn't used.
    kind = 'wheel';
    button = button === 0 ? 1 : -1; // 1 is up, towards older lines.
  }
  return { kind, button, x: Number(m[2]) - 1, y: Number(m[3]) - 1, alt: (code & ALT) !== 0, code };
}

/**
 * Builds the report a program expects for an event at `x`, `y` inside its pane.
 * Returns '' if its mouse mode doesn't include this kind of event.
 */
export function encodeMouse({ kind, code }, x, y, { mode, sgr }) {
  if (mode === 'none') return '';
  if (mode === 'x10' && kind !== 'press') return '';
  if (mode === 'vt200' && kind === 'drag') return '';
  if (sgr) return `\x1b[<${code};${x + 1};${y + 1}${kind === 'release' ? 'm' : 'M'}`;
  // The old format can't say which button was released, or go past column 223.
  if (x > 222 || y > 222) return '';
  const old = kind === 'release' ? code | 3 : code;
  return `\x1b[M${String.fromCharCode(32 + old, 33 + x, 33 + y)}`;
}
