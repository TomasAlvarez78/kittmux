import { formatMarkdown, formatPlain } from './markdown.js';
import { measure } from './render.js';

const WORD = /[\p{L}\p{N}\p{M}_\-./\\~:@%+?=&#$]/u;
const BASES = { text: 'text', head: 'strongAccent', code: 'note', link: 'accent', dim: 'dim' };
const FLAGS = { b: '1', i: '3', u: '4', s: '9' };

/** The theme's style for a role from markdown.js. */
function styleOf(t, role, selected) {
  const [base, flags = ''] = role.split('|');
  return [t[BASES[base]], ...[...flags].map((f) => FLAGS[f]), selected ? '7' : ''].filter(Boolean).join(';');
}

/** How far down a document is, at the end of a title row. */
export function drawProgress(grid, t, { progress }, { x, y, w }) {
  if (progress && w > 12) grid.text(x + w - progress.length - 1, y, ` ${progress}`, t.dim);
}

/** A document that can be scrolled and selected from. Formats itself to the width it's drawn at. */
export class Viewer {
  #key = null;
  #text = '';
  #markdown = false;
  #width = 0;

  constructor() {
    this.lines = [];
    this.scroll = 0;
    this.height = 1;
    this.selection = null; // [anchor, head], each { x, line }.
  }

  /** Sets the text. A new `key` is another document, so it starts at the top. */
  show(key, text, markdown) {
    if (key !== this.#key) this.scroll = 0;
    else if (text === this.#text) return;
    this.#key = key;
    this.#text = text;
    this.#markdown = markdown;
    this.#width = 0;
    this.selection = null;
  }

  scrollBy(lines) {
    this.scroll = Math.max(0, Math.min(this.lines.length - this.height, this.scroll + lines));
  }

  /** Scrolls for a key, and returns whether it was one of those. */
  key(name) {
    const page = Math.max(1, this.height - 1);
    const by = {
      up: -1, k: -1, down: 1, j: 1, pageup: -page, pagedown: page, ' ': page, home: -Infinity, g: -Infinity, end: Infinity, G: Infinity,
    }[name];
    if (by) this.scrollBy(by);
    return by !== undefined;
  }

  draw(grid, t, { x, y, w, h }) {
    if (w !== this.#width) {
      // Stay near the same place when the width changes.
      const place = this.lines.length ? this.scroll / this.lines.length : 0;
      const changed = this.#width > 0;
      this.lines = (this.#markdown ? formatMarkdown : formatPlain)(this.#text, w);
      this.#width = w;
      if (changed) {
        this.scroll = Math.round(place * this.lines.length);
        this.selection = null;
      }
    }
    this.height = Math.max(1, h);
    this.scrollBy(0);
    const [a, b] = this.#range();
    this.lines.slice(this.scroll, this.scroll + h).forEach((line, i) => {
      const n = this.scroll + i;
      let col = 0;
      for (const [text, role] of line.spans) {
        for (const [ch, width] of measure(text)) {
          if (col + width > w) break;
          const on = a && col >= line.gutter && within(a, b, col, n);
          grid.set(x + col, y + i, ch, styleOf(t, role, on), width);
          col += width;
        }
      }
    });
  }

  /** How far down the document is, or '' if it all fits. */
  get progress() {
    const rest = this.lines.length - this.height;
    return rest > 0 ? `${Math.round((this.scroll / rest) * 100)}%` : '';
  }

  select(anchor, head) {
    this.selection = [anchor, head];
  }

  /** Selects the word at a position. Returns false if there isn't one. */
  selectWord({ x, line }) {
    const chars = [];
    for (const [text] of this.lines[line]?.spans ?? []) for (const [ch, w] of measure(text)) for (let i = 0; i < w; i++) chars.push(ch);
    const isWord = (i) => chars[i] !== undefined && WORD.test(chars[i]);
    if (!isWord(x) || x < this.lines[line].gutter) return false;
    let from = x;
    let to = x;
    while (isWord(from - 1)) from--;
    while (isWord(to + 1)) to++;
    this.select({ x: from, line }, { x: to, line });
    return true;
  }

  #range() {
    if (!this.selection) return [];
    const [a, b] = this.selection;
    return a.line < b.line || (a.line === b.line && a.x <= b.x) ? [a, b] : [b, a];
  }

  selectedText() {
    const [a, b] = this.#range();
    if (!a) return '';
    let out = '';
    for (let n = a.line; n <= Math.min(b.line, this.lines.length - 1); n++) {
      const { spans, gutter, wrapped } = this.lines[n];
      let text = '';
      let col = 0;
      for (const [part] of spans) {
        for (const [ch, w] of measure(part)) {
          if (col >= gutter && within(a, b, col, n)) text += ch;
          col += w;
        }
      }
      if (n > a.line) out += { word: ' ', hard: '' }[wrapped] ?? '\n';
      out += text;
    }
    return out.split('\n').map((l) => l.trimEnd()).join('\n');
  }
}

const within = (a, b, x, line) => line >= a.line && line <= b.line && (line > a.line || x >= a.x) && (line < b.line || x <= b.x);
