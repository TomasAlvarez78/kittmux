// Rule evaluation and screen regions follow herdr's src/detect/manifest.rs (Apache-2.0). See NOTICE.

const isPrompt = (line) => line === '›' || line.startsWith('› ');
const isBlock = (line) => /^[•■✗✓]/.test(line);

/** A line of ─, optionally followed by a label when the line is at least three long. */
function isRule(line) {
  const m = /^(─+)\s*(.*)$/u.exec(line.trim());
  return m !== null && (m[2] === '' || m[1].length >= 3);
}

/** The last prompt, unless newer output follows it. */
function currentPrompt(lines) {
  const i = lines.findLastIndex(isPrompt);
  return i >= 0 && lines.slice(i + 1).some(isBlock) ? -1 : i;
}

/** Index of the second-to-last horizontal rule, which is the top of the prompt box. */
function promptBoxTop(lines) {
  const last = lines.findLastIndex(isRule);
  return last <= 0 ? -1 : lines.slice(0, last).findLastIndex(isRule);
}

function nonEmpty(lines) {
  return lines.flatMap((line, i) => (line.trim() ? [i] : []));
}

const regions = {
  whole_recent: (l) => l,
  after_last_prompt_marker: (l) => l.slice(l.findLastIndex(isPrompt) + 1),
  before_current_prompt_marker: (l) => {
    const i = currentPrompt(l);
    return i < 0 ? l : l.slice(0, i);
  },
  whole_recent_without_current_prompt_marker: (l) => (currentPrompt(l) < 0 ? l : []),
  prompt_box_body: (l) => {
    const top = promptBoxTop(l);
    if (top < 0) return [];
    const rest = l.slice(top + 1);
    return rest.slice(0, rest.findIndex(isRule));
  },
  last_non_empty_above_prompt_box: (l) => {
    const top = promptBoxTop(l);
    const above = top < 0 ? l : l.slice(0, top);
    const i = nonEmpty(above).at(-1);
    return i === undefined ? [] : [above[i]];
  },
  after_last_horizontal_rule: (l) => l.slice(l.findLastIndex(isRule) + 1),
  bottom_non_empty_lines: (l, n) => {
    const i = nonEmpty(l).slice(-n)[0];
    return i === undefined ? [] : l.slice(i);
  },
  top_non_empty_lines: (l, n) => {
    const i = nonEmpty(l).slice(0, n).at(-1);
    return i === undefined ? [] : l.slice(0, i + 1);
  },
};

export function region(spec, { screen = '', title = '', progress = '' }) {
  if (spec === 'osc_title') return title;
  if (spec === 'osc_progress') return progress;
  const [, name, count] = /^(\w+)(?:\((\d+)\))?$/.exec(spec);
  if (!regions[name]) throw new Error(`Unknown region: ${spec}`);
  return regions[name](screen.split('\n'), Number(count)).join('\n');
}

function matches(gate, text, lower, lines) {
  const nested = (g) => matches(g, text, lower, lines);
  return (gate.contains ?? []).every((s) => lower.includes(s))
    && (gate.regex ?? []).every((r) => r.test(text))
    && (gate.lineRegex ?? []).every((r) => lines.some((line) => r.test(line)))
    && (gate.all ?? []).every(nested)
    && (!gate.any || gate.any.some(nested))
    && !(gate.not ?? []).some(nested);
}

const NAMES = { working: 'working', blocked: 'waiting', idle: 'idle', unknown: 'unknown' };

/**
 * Returns { state, rule }. `state` is null when the screen says nothing about status
 * (a transcript viewer, for example) and the previous status should stay.
 */
export function detect(rules, input) {
  const cache = new Map();
  let best = null;
  for (const rule of rules) {
    if (best && best.priority >= rule.priority) continue;
    let r = cache.get(rule.region);
    if (!r) {
      const text = region(rule.region, input);
      r = [text, text.toLowerCase(), text.split('\n')];
      cache.set(rule.region, r);
    }
    if (matches(rule, ...r)) best = rule;
  }
  if (!best) return { state: 'idle', rule: null };
  return { state: best.skip ? null : NAMES[best.state], rule: best.id };
}
