import fs from 'node:fs';
import path from 'node:path';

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

export const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0);

/** Adds up records by day: [id, { day, amount }]. The same id is one record, and its largest amount counts. */
export function addUp(records) {
  const unique = new Map();
  for (const [id, record] of records) {
    if (!(unique.get(id)?.amount >= record.amount)) unique.set(id, record);
  }
  const days = {};
  for (const { day, amount } of unique.values()) if (amount) days[day] = (days[day] ?? 0) + amount;
  return days;
}

// What was already read: file -> { offset, records }.
const logs = new Map();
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

/** Adds up by day what the logs in a folder say. `wanted(name)` chooses them, and `read` is as in readLog. */
export async function readLogs(folder, wanted, read) {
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
