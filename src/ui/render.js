const WIDE = /\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]/u;
const ZERO = /^[\p{Mn}\p{Me}\p{Cf}]$/u;

const charWidth = (ch) => (ch >= ' ' && ch <= '~' ? 1 : ZERO.test(ch) ? 0 : WIDE.test(ch) ? 2 : 1);

/** Splits text into [character with its combining marks, width]. Control characters are dropped. */
export function measure(text) {
  const out = [];
  for (const ch of text.replace(/\p{Cc}/gu, '')) {
    const w = charWidth(ch);
    if (w === 0) {
      if (out.length) out.at(-1)[0] += ch;
    } else out.push([ch, w]);
  }
  return out;
}

export const textWidth = (text) => measure(text).reduce((sum, [, w]) => sum + w, 0);

/** Shortens text to a width. With `keepEnd`, the start is cut instead of the end. */
export function fit(text, width, keepEnd = false) {
  if (textWidth(text) <= width) return text;
  if (width < 1) return '';
  const chars = measure(text);
  if (keepEnd) chars.reverse();
  let used = 1;
  const kept = [];
  for (const [ch, w] of chars) {
    if (used + w > width) break;
    used += w;
    kept.push(ch);
  }
  return keepEnd ? `…${kept.reverse().join('')}` : `${kept.join('')}…`;
}

/** SGR parameters for one xterm cell. */
function cellStyle(cell, selected) {
  let s = '';
  if (cell.isBold()) s += ';1';
  if (cell.isDim()) s += ';2';
  if (cell.isItalic()) s += ';3';
  if (cell.isUnderline()) s += ';4';
  if (cell.isBlink()) s += ';5';
  if (Boolean(cell.isInverse()) !== selected) s += ';7';
  if (cell.isInvisible()) s += ';8';
  if (cell.isStrikethrough()) s += ';9';
  if (cell.isOverline()) s += ';53';
  if (cell.isFgRGB()) s += rgb(38, cell.getFgColor());
  else if (cell.isFgPalette()) s += `;38;5;${cell.getFgColor()}`;
  if (cell.isBgRGB()) s += rgb(48, cell.getBgColor());
  else if (cell.isBgPalette()) s += `;48;5;${cell.getBgColor()}`;
  return s.slice(1);
}
const rgb = (kind, c) => `;${kind};2;${(c >> 16) & 255};${(c >> 8) & 255};${c & 255}`;

/** One screenful of cells. The second half of a wide character is an empty string. */
export class Grid {
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.chars = new Array(cols * rows).fill(' ');
    this.styles = new Array(cols * rows).fill('');
    this.cursor = null;
    this.areas = [];
  }

  /** Makes a rectangle clickable. Later ones lie on top of earlier ones. */
  area(x, y, w, h, target) {
    this.areas.push({ x, y, w, h, target });
  }

  /** What was drawn at a position, or undefined. */
  hit(x, y) {
    return this.areas.findLast((a) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h)?.target;
  }

  set(x, y, ch, style, width = 1) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    if (width === 2 && x + 1 >= this.cols) {
      ch = ' ';
      width = 1;
    }
    const i = y * this.cols + x;
    // Writing over half of a wide character blanks the other half.
    if (this.chars[i] === '' && x > 0) this.chars[i - 1] = ' ';
    const next = i + width;
    if (x + width < this.cols && this.chars[next] === '') this.chars[next] = ' ';
    this.chars[i] = ch;
    this.styles[i] = style;
    if (width === 2) {
      this.chars[i + 1] = '';
      this.styles[i + 1] = style;
    }
  }

  /** Writes text and returns the column after it. */
  text(x, y, text, style = '', maxWidth = Infinity) {
    for (const [ch, w] of measure(fit(text, maxWidth))) {
      this.set(x, y, ch, style, w);
      x += w;
    }
    return x;
  }

  fill(x, y, w, h, style = '') {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) this.set(c, r, ' ', style);
  }

  /** Draws a terminal's screen, `offset` lines back into its scrollback. `selected` tests a cell. */
  terminal(term, { x, y, w, h }, offset = 0, selected = null) {
    const buffer = term.buffer.active;
    const cell = buffer.getNullCell();
    const top = Math.max(0, buffer.baseY - offset);
    for (let r = 0; r < Math.min(h, term.rows); r++) {
      const line = buffer.getLine(top + r);
      if (!line) continue;
      for (let c = 0; c < Math.min(w, line.length); c++) {
        if (!line.getCell(c, cell)) break;
        const width = cell.getWidth();
        if (width === 0) continue; // Written together with its first half.
        const fits = c + width <= w;
        this.set(x + c, y + r, fits ? cell.getChars() || ' ' : ' ', cellStyle(cell, selected?.(c, top + r) ?? false), fits ? width : 1);
      }
    }
  }
}

/** The escape codes that turn one frame into the next. Pass null to draw everything. */
export function diff(prev, next) {
  if (prev && (prev.cols !== next.cols || prev.rows !== next.rows)) prev = null;
  let out = prev ? '' : '\x1b[0m\x1b[2J';
  let style = null;
  for (let y = 0; y < next.rows; y++) {
    let at = -1; // Column the real cursor is at, or -1 if that isn't certain.
    for (let x = 0; x < next.cols; x++) {
      const i = y * next.cols + x;
      const ch = next.chars[i];
      if (ch === '') continue;
      if (prev && prev.chars[i] === ch && prev.styles[i] === next.styles[i]) continue;
      if (at !== x) out += `\x1b[${y + 1};${x + 1}H`;
      if (style !== next.styles[i]) {
        style = next.styles[i];
        out += `\x1b[0${style && `;${style}`}m`;
      }
      out += ch;
      // Terminals disagree on the width of some symbols, so reposition after any of them.
      at = ch.length === 1 && ch >= ' ' && ch <= '~' ? x + 1 : -1;
    }
  }
  if (out) out += '\x1b[0m';
  const { cursor } = next;
  if (!out && JSON.stringify(prev?.cursor) === JSON.stringify(cursor)) return '';
  out = `\x1b[?25l${out}`;
  if (cursor) out += `\x1b[${cursor.y + 1};${cursor.x + 1}H\x1b[?25h`;
  return `\x1b[?2026h${out}\x1b[?2026l`;
}
