import { measure, textWidth } from './render.js';

/**
 * Formatted text is a list of lines: { spans, gutter, wrapped }. `spans` is [text, role] pairs,
 * where a role is a base ('text', 'head', 'code', 'link' or 'dim') and optional flags after a
 * '|': b bold, i italic, s struck out, u underlined. `gutter` is how many columns at the start
 * aren't part of the text, such as line numbers. `wrapped` says the line continues the one
 * before it: 'word' where a space was dropped, 'hard' in the middle of a word.
 */
const MAX_PARAGRAPH = 20_000; // Longer ones are shown without inline formatting.

const flag = (role, f) => (role.includes('|') ? (role.split('|')[1].includes(f) ? role : role + f) : `${role}|${f}`);
const base = (role, name) => (role.includes('|') ? `${name}|${role.split('|')[1]}` : name);

/** Adds text to a list of spans, joining it to the last one if the role is the same. */
function put(spans, text, role) {
  if (!text) return;
  if (spans.at(-1)?.[1] === role) spans.at(-1)[0] += text;
  else spans.push([text, role]);
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&nbsp;': ' ', '&#39;': '\'' };
const isWordChar = (ch) => ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);

/** Bold, italic, struck out, code, links and images inside a paragraph. */
export function inline(text, role = 'text', spans = []) {
  if (text.length > MAX_PARAGRAPH) {
    put(spans, text, role);
    return spans;
  }
  let plain = '';
  const flush = () => {
    put(spans, plain, role);
    plain = '';
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i, i + 12);
    const ch = text[i];
    if (ch === '\\' && /[!-/:-@[-`{-~]/.test(text[i + 1] ?? '')) {
      plain += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const ticks = /^`+/.exec(text.slice(i))[0];
      let end = text.indexOf(ticks, i + ticks.length);
      while (end >= 0 && text[end + ticks.length] === '`') {
        while (text[end] === '`') end++;
        end = text.indexOf(ticks, end);
      }
      if (end >= 0) {
        flush();
        const code = text.slice(i + ticks.length, end);
        put(spans, /^ .*[^ ].* $/.test(code) ? code.slice(1, -1) : code, base(role, 'code'));
        i = end + ticks.length;
      } else {
        plain += ticks;
        i += ticks.length;
      }
      continue;
    }
    if (ch === '[' || (ch === '!' && text[i + 1] === '[')) {
      const image = ch === '!';
      const link = readLink(text, image ? i + 1 : i);
      if (link) {
        flush();
        if (image) put(spans, `[image: ${link.label || link.url}]`, base(role, 'dim'));
        else {
          inline(link.label, flag(base(role, 'link'), 'u'), spans);
          if (link.url && link.url !== link.label && !link.url.startsWith('#')) put(spans, ` (${link.url})`, base(role, 'dim'));
        }
        i = link.end;
        continue;
      }
    }
    const auto = ch === '<' && /^<((?:https?:\/\/|mailto:)[^\s<>]{1,2000})>/.exec(text.slice(i, i + 2100));
    if (auto) {
      flush();
      put(spans, auto[1], flag(base(role, 'link'), 'u'));
      i += auto[0].length;
      continue;
    }
    const mark = /^(\*\*|__|~~|\*|_)/.exec(rest)?.[1];
    if (mark) {
      const end = closing(text, i, mark);
      if (end >= 0) {
        flush();
        inline(text.slice(i + mark.length, end), flag(role, mark === '~~' ? 's' : mark.length === 2 ? 'b' : 'i'), spans);
        i = end + mark.length;
      } else {
        plain += mark;
        i += mark.length;
      }
      continue;
    }
    const entity = ch === '&' && /^&(?:amp|lt|gt|quot|nbsp|#39);/.exec(rest)?.[0];
    plain += entity ? ENTITIES[entity] : ch;
    i += entity ? entity.length : 1;
  }
  flush();
  return spans;
}

/** Where the text opened by `mark` at `start` ends, or -1. */
function closing(text, start, mark) {
  const from = start + mark.length;
  if (/\s/.test(text[from] ?? ' ')) return -1;
  if (mark[0] === '_' && isWordChar(text[start - 1])) return -1; // snake_case isn't italic.
  for (let i = text.indexOf(mark, from + 1); i >= 0; i = text.indexOf(mark, i + 1)) {
    if (/\s/.test(text[i - 1]) || text[i - 1] === '\\') continue;
    if (mark[0] === '_' && isWordChar(text[i + mark.length])) continue;
    if (mark.length === 1 && text[i + 1] === mark) { // Part of ** or __, so skip both.
      i++;
      continue;
    }
    if (mark.length === 2 && text[i + 2] === mark[0]) continue; // *** closes the inner one first.
    return i;
  }
  return -1;
}

/** Reads [label](url "title") or [label][ref] at a position. */
function readLink(text, start) {
  let depth = 0;
  let i = start;
  for (; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '[') depth++;
    else if (text[i] === ']' && --depth === 0) break;
  }
  if (i >= text.length || text[i + 1] !== '(') return null;
  let parens = 0;
  let end = i + 1;
  for (; end < text.length; end++) {
    if (text[end] === '(') parens++;
    else if (text[end] === ')' && --parens === 0) break;
  }
  if (end >= text.length) return null;
  const url = text.slice(i + 2, end).trim().replace(/\s+["'(].*$/s, '').replace(/^<(.*)>$/, '$1');
  return { label: text.slice(start + 1, i), url, end: end + 1 };
}

/** Breaks spans into lines at spaces. `first` and `rest` are spans put before each line. */
export function wrap(spans, width, first = [], rest = first) {
  const widthOf = (list) => list.reduce((sum, [text]) => sum + textWidth(text), 0);
  const lines = [];
  let line;
  let used;
  let room;
  let word = [];
  let wordWidth = 0;
  let space = null;
  const start = (wrapped) => {
    const prefix = wrapped ? rest : first;
    const gutter = widthOf(prefix);
    line = { spans: prefix.map((s) => [...s]), gutter: wrapped ? gutter : 0, wrapped };
    room = Math.max(1, width - gutter);
    used = 0;
    lines.push(line);
  };
  const endWord = () => {
    if (!word.length) return;
    const gap = space !== null && used > 0 ? 1 : 0;
    if (used > 0 && used + gap + wordWidth > room) start('word');
    else if (gap) {
      put(line.spans, ' ', space);
      used++;
    }
    for (const [ch, w, role] of word) {
      if (used + w > room && used > 0) start('hard');
      put(line.spans, ch, role);
      used += w;
    }
    word = [];
    wordWidth = 0;
    space = null;
  };
  start('');
  for (const [text, role] of spans) {
    for (const part of text.split(/(\n)/)) {
      if (part === '\n') {
        endWord();
        start('word');
        line.wrapped = '';
        continue;
      }
      for (const [ch, w] of measure(part)) {
        if (ch === ' ') {
          endWord();
          space ??= role;
        } else {
          word.push([ch, w, role]);
          wordWidth += w;
        }
      }
    }
  }
  endWord();
  return lines;
}

const expandTabs = (line) => {
  if (!line.includes('\t')) return line;
  let out = '';
  for (const part of line.split(/(\t)/)) out += part === '\t' ? ' '.repeat(4 - (out.length % 4)) : part;
  return out;
};

/** Breaks a line anywhere, keeping its spaces. */
function chop(text, width) {
  if (/^[ -~]*$/.test(text)) {
    const out = [];
    for (let i = 0; i < text.length || i === 0; i += width) out.push(text.slice(i, i + width));
    return out;
  }
  const out = [''];
  let used = 0;
  for (const [ch, w] of measure(text)) {
    if (used + w > width && used > 0) {
      out.push('');
      used = 0;
    }
    out[out.length - 1] += ch;
    used += w;
  }
  return out;
}

const splitLines = (text) => text.replace(/^﻿/, '').split(/\r\n|\r|\n/);

/** Formats any other text file, with line numbers. */
export function formatPlain(text, width) {
  const source = splitLines(text);
  if (source.length > 1 && source.at(-1) === '') source.pop();
  const digits = String(source.length).length;
  const gutter = width > digits + 12 ? digits + 2 : 0;
  return source.flatMap((line, i) => chop(expandTabs(line), Math.max(1, width - gutter)).map((part, j) => ({
    spans: gutter ? [[j ? ' '.repeat(gutter) : `${String(i + 1).padStart(digits)}  `, 'dim'], [part, 'text']] : [[part, 'text']],
    gutter,
    wrapped: j ? 'hard' : '',
  })));
}

const FENCE = /^( *)(`{3,}|~{3,})\s*([^`]*)$/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])(?:\s+(.*)|)$/;
const QUOTE = /^ {0,3}> ?(.*)$/;
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

const isTable = (lines, i) => lines[i].includes('|') && lines[i + 1]?.includes('-') && lines[i + 1].includes('|')
  && DELIMITER.test(lines[i + 1]) && cells(lines[i]).length === cells(lines[i + 1]).length;
const startsBlock = (lines, i) => !lines[i].trim() || FENCE.test(lines[i]) || HEADING.test(lines[i])
  || RULE.test(lines[i]) || ITEM.test(lines[i]) || QUOTE.test(lines[i]) || isTable(lines, i);

function cells(row) {
  const out = [''];
  let code = false;
  const text = row.trim().replace(/^\|/, '');
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && text[i + 1] === '|') {
      out[out.length - 1] += '|';
      i++;
    } else if (text[i] === '|' && !code) out.push('');
    else {
      if (text[i] === '`') code = !code;
      out[out.length - 1] += text[i];
    }
  }
  if (out.length > 1 && !out.at(-1).trim()) out.pop();
  return out.map((c) => c.trim());
}

/** Formats Markdown to fit a width. */
export function formatMarkdown(text, width) {
  const lines = splitLines(text).map(expandTabs);
  const out = [];
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      for (const line of lines.splice(0, end + 1).slice(1, -1)) out.push(...wrap([[line, 'dim']], width));
    }
  }
  blocks(lines, Math.max(1, width), [], out);
  while (out.length && !out.at(-1).spans.some(([s]) => s.trim())) out.pop();
  return out;
}

function blocks(lines, width, prefix, out) {
  const blank = () => {
    const last = out.at(-1);
    if (last && !last.blank) out.push({ spans: prefix.map((s) => [...s]), gutter: 0, wrapped: '', blank: true });
  };
  const indented = (n, ...spans) => [...prefix, ...(n ? [[' '.repeat(n), 'text']] : []), ...spans];
  const maxIndent = Math.max(0, Math.floor(width / 3));
  let listIndents = []; // Source columns of the lists we're in.
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      blank();
      i++;
      continue;
    }
    if (line.trimStart().startsWith('<!--')) {
      while (i < lines.length && !lines[i].includes('-->')) i++;
      i++;
      continue;
    }
    const inList = line.search(/\S/) > 0 && listIndents.length > 0;
    if (!inList && !ITEM.test(line)) listIndents = [];
    const depth = Math.min(maxIndent, listIndents.length * 2);

    const fence = FENCE.exec(line);
    if (fence) {
      const [, pad, mark] = fence;
      const gutter = indented(depth, ['  ', 'code']);
      const room = Math.max(1, width - depth - 2 - prefix.reduce((sum, [s]) => sum + textWidth(s), 0));
      for (i++; i < lines.length && !(lines[i].trim().startsWith(mark) && /^[`~]+$/.test(lines[i].trim())); i++) {
        const code = lines[i].startsWith(pad) ? lines[i].slice(pad.length) : lines[i].trimStart();
        chop(code, room).forEach((part, j) => {
          out.push({ spans: [...gutter.map((s) => [...s]), [part, 'code']], gutter: widthOf(gutter), wrapped: j ? 'hard' : '' });
        });
      }
      i++;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blank();
      const level = heading[1].length;
      const title = inline(heading[2] ?? '', 'head|b');
      out.push(...wrap(title, width, level > 2 ? indented(0, ['› ', 'dim']) : prefix, level > 2 ? indented(2) : prefix));
      if (level === 1) out.push({ spans: indented(0, ['─'.repeat(Math.max(1, width - widthOf(prefix))), 'dim']), gutter: 0, wrapped: '' });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push({ spans: indented(0, ['─'.repeat(Math.max(1, width - widthOf(prefix))), 'dim']), gutter: 0, wrapped: '' });
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const inner = [];
      for (; i < lines.length && (QUOTE.test(lines[i]) || !startsBlock(lines, i)); i++) inner.push(QUOTE.exec(lines[i])?.[1] ?? lines[i]);
      if (prefix.length < 8) blocks(inner, width, [...prefix, ['│ ', 'dim']], out);
      else out.push(...wrap([[inner.join(' '), 'text']], width, prefix));
      continue;
    }
    if (isTable(lines, i)) {
      const rows = [cells(lines[i])];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) rows.push(cells(lines[i]));
      table(rows, width, indented(depth), out);
      continue;
    }
    const item = ITEM.exec(line);
    let first = indented(depth);
    let rest = first;
    let body = line.trim();
    if (item) {
      const column = item[1].length;
      while (listIndents.length && listIndents.at(-1) > column) listIndents.pop();
      if (listIndents.at(-1) !== column) listIndents.push(column);
      const at = Math.min(maxIndent, (listIndents.length - 1) * 2);
      body = item[3] ?? '';
      const task = /^\[([ xX])\]\s+/.exec(body);
      if (task) body = body.slice(task[0].length);
      const marker = task ? (task[1] === ' ' ? '☐ ' : '☑ ') : /\d/.test(item[2]) ? `${item[2]} ` : '• ';
      first = indented(at, [marker, 'link']);
      rest = indented(at + textWidth(marker));
    }
    // A paragraph runs until the next block. Lines join, unless one ends in two spaces or a backslash.
    let paragraph = body;
    for (i++; i < lines.length && !startsBlock(lines, i); i++) {
      if (/^ {0,3}=+\s*$/.test(lines[i]) && !item) {
        out.push(...wrap(inline(paragraph, 'head|b'), width, first, rest));
        paragraph = null;
        i++;
        break;
      }
      const hard = /( {2}|\\)$/.test(lines[i - 1]);
      paragraph = `${hard ? paragraph.replace(/\\$/, '') : paragraph}${hard ? '\n' : ' '}${lines[i].trim()}`;
    }
    if (paragraph !== null) out.push(...wrap(inline(paragraph), width, first, rest));
  }
}

const widthOf = (spans) => spans.reduce((sum, [text]) => sum + textWidth(text), 0);

/** Draws a table. Cells wrap, and if there's no room for columns, each row becomes a short list. */
function table(rows, width, prefix, out) {
  const count = rows[0].length;
  const room = width - widthOf(prefix) - (count - 1) * 3;
  const content = rows.map((row, r) => Array.from({ length: count }, (_, c) => inline(row[c] ?? '', r ? 'text' : 'text|b')));
  if (room < count * 6) {
    rows.slice(1).forEach((row, r) => {
      if (r) out.push({ spans: prefix.map((s) => [...s]), gutter: 0, wrapped: '', blank: true });
      for (let c = 0; c < count; c++) {
        out.push(...wrap([...content[0][c], [': ', 'text|b'], ...content[r + 1][c]], width, prefix, [...prefix, ['  ', 'text']]));
      }
    });
    return;
  }
  const widths = Array.from({ length: count }, (_, c) => Math.max(1, ...content.map((row) => widthOf(row[c]))));
  // Take space from the widest column until everything fits.
  for (let extra = widths.reduce((a, b) => a + b, 0) - room; extra > 0; extra--) widths[widths.indexOf(Math.max(...widths))]--;
  content.forEach((row, r) => {
    const parts = row.map((spans, c) => wrap(spans, widths[c]));
    const height = Math.max(...parts.map((p) => p.length));
    for (let y = 0; y < height; y++) {
      const spans = prefix.map((s) => [...s]);
      parts.forEach((part, c) => {
        if (c) spans.push([' │ ', 'dim']);
        const line = part[y]?.spans ?? [];
        spans.push(...line);
        const pad = widths[c] - widthOf(line);
        if (pad > 0 && c < count - 1) spans.push([' '.repeat(pad), 'text']);
      });
      out.push({ spans, gutter: 0, wrapped: '' });
    }
    if (r === 0) out.push({ spans: [...prefix, [widths.map((w) => '─'.repeat(w)).join('─┼─'), 'dim']], gutter: 0, wrapped: '' });
  });
}
