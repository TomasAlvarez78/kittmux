import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/*
 * How much each tool was used per day, from its own logs on this computer. Only dates, ids and
 * counts are taken from them. Tokens are what was sent, stored in the cache and written; text
 * read again from the cache isn't counted.
 */

/** A local date as 2026-12-15. */
export function dayOf(time) {
  const d = new Date(time);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0);

/** Adds up records by day: [id, { day, amount }]. The same id is one record, and its largest amount counts. */
function addUp(records) {
  const unique = new Map();
  for (const [id, record] of records) {
    if (!(unique.get(id)?.amount >= record.amount)) unique.set(id, record);
  }
  const days = {};
  for (const { day, amount } of unique.values()) if (amount) days[day] = (days[day] ?? 0) + amount;
  return days;
}

// What was already read: file -> { offset, records } for logs, { stamp, records } for databases.
const logs = new Map();
const databases = new Map();
const reading = new Map(); // file -> the last read of a log, which may still be running.

/**
 * Reads what was added to a log since last time. `read(line)` returns [id, time, amount] or null.
 * Calls for the same log wait for each other, so nothing is read twice or skipped.
 */
function readLog(file, read) {
  const result = (reading.get(file) ?? Promise.resolve()).catch(() => {}).then(() => readNew(file, read));
  reading.set(file, result);
  return result;
}

async function readNew(file, read) {
  const { size } = await fs.promises.stat(file);
  let seen = logs.get(file);
  if (!seen || size < seen.offset) logs.set(file, seen = { offset: 0, records: new Map() });
  if (size === seen.offset) return seen.records;
  let rest = Buffer.alloc(0);
  for await (const chunk of fs.createReadStream(file, { start: seen.offset, highWaterMark: 1024 * 1024 })) {
    const data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    const end = data.lastIndexOf(10) + 1; // The last line may still be being written.
    rest = data.subarray(end);
    if (!end) continue;
    seen.offset += end;
    for (const line of data.toString('utf8', 0, end).split('\n')) {
      let found = null;
      try {
        found = read(line);
      } catch { /* Damaged, or without usage. */ }
      if (!found) continue;
      const [id, time, amount] = found;
      const at = Date.parse(time);
      if (!Number.isFinite(at) || !(amount >= 0)) continue;
      if (!(seen.records.get(id)?.amount >= amount)) seen.records.set(id, { day: dayOf(at), amount });
    }
  }
  return seen.records;
}

async function readLogs(folder, wanted, read) {
  let names = [];
  try {
    names = await fs.promises.readdir(folder, { recursive: true });
  } catch { /* Not used yet. */ }
  const records = [];
  for (const name of names.filter(wanted)) {
    try {
      records.push(...await readLog(path.join(folder, name), read));
    } catch { /* Deleted or locked meanwhile. */ }
  }
  return addUp(records);
}

export function claudeDaily() {
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return readLogs(path.join(home, 'projects'), (n) => n.endsWith('.jsonl'), (line) => {
    if (!line.includes('"usage"')) return null;
    const { type, timestamp, requestId, message } = JSON.parse(line);
    if (type !== 'assistant' || !message.id) return null;
    const { input_tokens: input, output_tokens: output, cache_creation_input_tokens: stored } = message.usage;
    return [`${message.id} ${requestId}`, timestamp, count(input) + count(stored) + count(output)];
  });
}

/** Copilot counts in credits. */
export function copilotDaily() {
  const home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  return readLogs(path.join(home, 'session-state'), (n) => path.basename(n) === 'events.jsonl', (line) => {
    if (!line.includes('"session.usage_record"')) return null;
    const { type, id, timestamp, data } = JSON.parse(line);
    if (type !== 'session.usage_record') return null;
    return [data.usage.accounting?.usageId ?? id ?? timestamp, timestamp, data.usage.copilotUsage.totalNanoAiu / 1e9];
  });
}

/** The top-level fields of a protobuf message: number -> value or bytes. The first of each is kept. */
export function protobuf(data) {
  const out = new Map();
  let i = 0;
  const varint = () => {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      if (i >= data.length) throw new Error('cut off');
      const byte = data[i++];
      value += (byte & 127) * scale;
      if (byte < 128) return value;
    }
  };
  while (i < data.length) {
    const key = varint();
    const field = Math.floor(key / 8);
    let value = null;
    if (key % 8 === 0) value = varint();
    else if (key % 8 === 2) {
      const size = varint();
      if (i + size > data.length) throw new Error('cut off');
      value = data.subarray(i, i += size);
    } else if (key % 8 === 1) i += 8;
    else if (key % 8 === 5) i += 4;
    else throw new Error('unknown format');
    if (value !== null && !out.has(field)) out.set(field, value);
  }
  return out;
}

/**
 * Antigravity keeps each conversation in a database. Its replies' details (undocumented, found by
 * comparing with the totals it reports) have the start time in field 1, and tokens in field 9:
 * 2 sent, 3 written, 5 read from the cache.
 */
export async function antigravityDaily() {
  const folder = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'conversations');
  let names = [];
  try {
    names = fs.readdirSync(folder).filter((n) => n.endsWith('.db'));
  } catch { /* Not used yet. */ }
  if (!names.length) return {};
  const { DatabaseSync } = await import('node:sqlite');
  const records = [];
  let problems = 0;
  for (const name of names) {
    const file = path.join(folder, name);
    let seen = databases.get(file);
    try {
      const { mtimeMs, size } = fs.statSync(file);
      const wal = fs.statSync(`${file}-wal`, { throwIfNoEntry: false });
      const unsaved = wal?.size ?? 0;
      const stamp = [mtimeMs, size, wal?.mtimeMs, unsaved].join(' ');
      if (seen?.stamp !== stamp) {
        const url = pathToFileURL(file);
        // Without newer data waiting beside it, opening it as unchangeable leaves no files behind.
        if (!unsaved) url.searchParams.set('immutable', '1');
        const db = new DatabaseSync(url, { readOnly: true });
        try {
          seen = { stamp, records: replies(db, name) };
        } finally {
          db.close();
        }
        databases.set(file, seen);
      }
    } catch {
      problems++; // Busy or changed format. What was read before still counts.
    }
    if (seen) records.push(...seen.records);
  }
  if (problems === names.length) throw new Error('unknown format');
  return addUp(records);
}

function replies(db, name) {
  const found = [];
  const rows = db.prepare('SELECT idx, metadata FROM steps WHERE step_type = 15 AND metadata IS NOT NULL').all();
  for (const { idx, metadata } of rows) {
    const fields = protobuf(metadata);
    const usage = fields.get(9);
    if (!(usage instanceof Uint8Array)) continue; // Not finished.
    const tokens = protobuf(usage);
    const seconds = protobuf(fields.get(1)).get(1);
    const amount = count(tokens.get(2)) + count(tokens.get(3));
    // Dates far off mean the format has changed.
    if (!(seconds > 1.7e9 && seconds < 4e9)) throw new Error('unknown format');
    found.push([`${name} ${idx}`, { day: dayOf(seconds * 1000), amount }]);
  }
  if (rows.length && !found.length && rows.length > 2) throw new Error('unknown format');
  return found;
}

/** Keeps the daily totals, because the tools delete old logs. */
export class History {
  constructor(store) {
    this.store = store;
    this.file = path.join(store.dir, 'usage.json');
    this.tools = {};
    try {
      const { tools } = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const [tool, days] of Object.entries(tools)) {
        this.tools[tool] = Object.fromEntries(Object.entries(days)
          .filter(([day, amount]) => /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(amount) && amount > 0));
      }
    } catch { /* None yet, or damaged: the logs still have the last weeks. */ }
  }

  days(tool) {
    return this.tools[tool] ?? {};
  }

  /** Adds what was just read. A day never shrinks when its logs are deleted. */
  add(tool, days) {
    const known = this.tools[tool] ??= {};
    let changed = false;
    for (const [day, amount] of Object.entries(days)) {
      if (!(amount > (known[day] ?? 0))) continue;
      known[day] = amount;
      changed = true;
    }
    if (!changed) return;
    try {
      this.store.write(this.file, { version: 1, tools: this.tools });
    } catch { /* The graph still works without the file. */ }
  }
}

export function showAmount(n, unit) {
  if (unit === 'credits') return `${n === 0 ? 0 : n < 0.01 ? '<0.01' : n.toFixed(n < 10 ? 2 : 0)}`;
  if (n < 1000) return String(Math.round(n));
  if (n < 999_500) return `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}K`;
  return `${(n / 1e6).toFixed(n < 99.5e6 ? 1 : 0)}M`;
}

/** The total of the last `n` days, today included. */
export function lastDays(days, n, now = Date.now()) {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const date = new Date(now);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - i);
    sum += days[dayOf(date)] ?? 0;
  }
  return sum;
}

/**
 * Lays out the last `weeks` weeks: { weeks: [[{ day, amount, level }]], months: [[column, name]] }.
 * Weeks start on Monday. `level` goes from 0 to 4, or is null for days still to come. Amounts are
 * spread by their square root, so one very busy day doesn't flatten all the others.
 */
export function calendar(days, weeks, now = Date.now()) {
  const date = new Date(now);
  date.setHours(12, 0, 0, 0); // Noon, so changing the clocks doesn't skip a day.
  const today = dayOf(date);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7) - (weeks - 1) * 7);
  const out = { weeks: [], months: [] };
  for (let w = 0; w < weeks; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      const day = dayOf(date);
      week.push({ day, amount: days[day] ?? 0 });
      if ((w === 0 && d === 0) || date.getDate() === 1) {
        out.months.push([w, date.toLocaleDateString('en', { month: 'short' })]);
      }
      date.setDate(date.getDate() + 1);
    }
    out.weeks.push(week);
  }
  const most = Math.max(...out.weeks.flat().map((d) => d.amount));
  for (const cell of out.weeks.flat()) {
    cell.level = cell.day > today ? null : cell.amount ? Math.max(1, Math.ceil(Math.sqrt(cell.amount / most) * 4)) : 0;
  }
  // Names are three letters in columns two wide, so the first gives way to one right after it.
  out.months = out.months.filter(([w], i) => !(out.months[i + 1]?.[0] - w < 2));
  return out;
}
