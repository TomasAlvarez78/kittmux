const WORD = /[\p{L}\p{N}\p{M}_\-./\\~:@%+?=&#$]/u;

/**
 * Text selected in a pane, from `anchor` to `head`, both included. Each is { x, line },
 * where `line` counts from the top of the scrollback. `trimmed` follows old lines
 * being dropped, so the selection stays on its text.
 */
export class Selection {
  #markers;

  constructor(term, anchor, head = anchor) {
    this.term = term;
    this.buffer = term.buffer.active.type;
    this.set(anchor, head);
  }

  set(anchor, head) {
    this.dispose();
    this.anchor = anchor;
    this.head = head;
    const { baseY, cursorY } = this.term.buffer.active;
    // Full-screen programs have no scrollback, so nothing moves there.
    this.#markers = this.buffer === 'normal'
      ? [anchor, head].map((p) => this.term.registerMarker(p.line - baseY - cursorY)) : [];
  }

  /** Moves the end being dragged. The other end stays on its text. */
  extend(head) {
    this.set({ x: this.anchor.x, line: this.#markers[0]?.line ?? this.anchor.line }, head);
  }

  /** The two ends in reading order, or null if the text is gone. */
  range() {
    if (this.term.buffer.active.type !== this.buffer) return null;
    const ends = [this.anchor, this.head].map((p, i) => ({ x: p.x, line: this.#markers[i]?.line ?? p.line }));
    if (ends.some((p) => p.line < 0)) return null;
    return ends[0].line < ends[1].line || (ends[0].line === ends[1].line && ends[0].x <= ends[1].x) ? ends : ends.reverse();
  }

  /** Returns a test for whether a cell is selected. */
  tester() {
    const range = this.range();
    if (!range) return null;
    const [a, b] = range;
    return (x, line) => line >= a.line && line <= b.line
      && (line > a.line || x >= a.x) && (line < b.line || x <= b.x);
  }

  text() {
    const range = this.range();
    if (!range) return '';
    const [a, b] = range;
    const buffer = this.term.buffer.active;
    let out = '';
    for (let y = a.line; y <= b.line; y++) {
      const line = buffer.getLine(y);
      if (!line) break;
      const continues = y < b.line && buffer.getLine(y + 1)?.isWrapped;
      out += line.translateToString(!continues, y === a.line ? a.x : 0, y === b.line ? b.x + 1 : line.length);
      if (y < b.line && !continues) out += '\n';
    }
    return out;
  }

  /** Extends to the whole word under the pointer. Returns false if there isn't one. */
  selectWord() {
    const { x, line } = this.anchor;
    const row = this.term.buffer.active.getLine(line);
    // The second half of a wide character is empty, and belongs with the first.
    const isWord = (i) => {
      const cell = row?.getCell(i);
      return cell !== undefined && (cell.getWidth() === 0 ? i > 0 && isWord(i - 1) : WORD.test(cell.getChars()));
    };
    if (!isWord(x)) return false;
    let from = x;
    let to = x;
    while (isWord(from - 1)) from--;
    while (isWord(to + 1)) to++;
    this.set({ x: from, line }, { x: to, line });
    return true;
  }

  dispose() {
    for (const m of this.#markers ?? []) m?.dispose();
    this.#markers = [];
  }
}
