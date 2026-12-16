import { characters, step } from '../line.js';
import { textWidth } from '../render.js';

// How a text is laid out on screen: long lines take several rows, as { line, start, end }.

/** The width of text on screen, where a tab is one space. */
export const widthOf = (text) => textWidth(text.replaceAll('\t', ' '));

/** Splits the lines into rows of a width, as [{ line, start, end }], between words if possible. */
export function wrapLines(lines, width) {
  const rows = [];
  lines.forEach((text, line) => {
    if (text.length <= width && /^[ -~]*$/.test(text)) {
      rows.push({ line, start: 0, end: text.length });
      return;
    }
    let start = 0;
    let at = 0;
    let used = 0;
    let space = 0;
    for (const [ch, w] of characters(text)) {
      if (used + w > width && at > start) {
        const end = space > start ? space : at;
        rows.push({ line, start, end });
        used = widthOf(text.slice(end, at));
        start = end;
      }
      used += w;
      at += ch.length;
      if (ch === ' ') space = at;
    }
    rows.push({ line, start, end: text.length });
  });
  return rows;
}

/** Which of the rows has the cursor. */
export const cursorRow = (rows, { row, at }) => rows.findLastIndex((r) => r.line === row && r.start <= at);

/** The place in a line that's shown in a column of one of its rows. */
export function columnAt(line, { start, end }, column) {
  let at = start;
  let used = 0;
  for (const [ch, w] of characters(line.slice(start, end))) {
    if (used + w > column) break;
    used += w;
    at += ch.length;
  }
  // The end of a wrapped row is also the start of the next one, so stay on this one.
  return at === end && end < line.length ? step(line, end, -1) : at;
}
