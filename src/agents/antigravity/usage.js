import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { addUp, count, dayOf } from '../shared/daily.js';
import { run } from '../shared/usage.js';
import { antigravityHome } from './home.js';

const when = (iso) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString('en', { month: 'short', day: 'numeric' });
  return `${day} at ${date.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase()}`;
};

export function parseAntigravity(output) {
  const groups = JSON.parse(output).command.data.groups.map(({ name, buckets }) => ({
    name: `Antigravity · ${name}`,
    rows: buckets.filter((b) => Number.isFinite(b.remaining_fraction)).map((b) => ({
      label: { '5h': '5 hours', weekly: 'Week' }[b.window] ?? b.name,
      used: Math.min(1, Math.max(0, 1 - b.remaining_fraction)),
      // An untouched limit comes with a reset time that means nothing.
      resets: b.reset_time && b.remaining_fraction < 1 ? when(b.reset_time) : '',
    })).sort((a, b) => (a.label === '5 hours' ? -1 : b.label === '5 hours' ? 1 : 0)),
  })).filter((g) => g.rows.length);
  if (!groups.length) throw new Error('unknown format');
  return groups;
}

export async function antigravityUsage() {
  return parseAntigravity(await run('agy', ['usage', '--json']));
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

// What was already read: file -> { stamp, records }.
const databases = new Map();

/**
 * Antigravity keeps each conversation in a database. Its replies' details (undocumented, found by
 * comparing with the totals it reports) have the start time in field 1, and tokens in field 9:
 * 2 sent, 3 written, 5 read from the cache.
 */
export async function antigravityDaily() {
  const folder = path.join(antigravityHome(), 'conversations');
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
