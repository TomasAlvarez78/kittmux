import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { antigravityDaily, protobuf } from '../../src/agents/antigravity/usage.js';
import { claudeDaily } from '../../src/agents/claude/usage.js';
import { copilotDaily } from '../../src/agents/copilot/usage.js';
import { dayOf } from '../../src/agents/shared/daily.js';
import { DailyTotals, calendar, lastDays, showAmount } from '../../src/agents/shared/totals.js';
import { tempDir } from '../helpers/temp.js';

const home = tempDir();
const saved = { ...process.env };
Object.assign(process.env, { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, 'claude'), COPILOT_HOME: path.join(home, 'copilot') });
after(() => {
  process.env = saved;
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
});

const at = (...parts) => new Date(...parts);
const reply = (id, time, usage) => `${JSON.stringify({ type: 'assistant', timestamp: time.toISOString(), requestId: `r${id}`, message: { id, usage } })}\n`;

test('Claude tokens: copies count once, days change at local midnight, cache reads are left out', async () => {
  const folder = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', 'a', 'deep');
  assert.deepEqual(await claudeDaily(), {}); // Never used.
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, 'one.jsonl');
  const usage = { input_tokens: 1, output_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 9999 };
  const late = reply('a', at(2026, 11, 1, 23, 59, 59), usage);
  fs.writeFileSync(file, late + late + reply('b', at(2026, 11, 2, 0, 0, 1), { output_tokens: 5 })
    + 'damaged "usage"\n' + `${JSON.stringify({ type: 'user', message: { usage } })}\n`
    + reply('c', at(NaN) > 0 ? null : at(2026, 11, 2, 9), { output_tokens: 'x' }));
  // A resumed conversation copies replies to another file. The finished one, with more tokens, counts.
  fs.writeFileSync(path.join(folder, 'two.jsonl'), reply('b', at(2026, 11, 2, 0, 0, 1), { output_tokens: 7 }));
  assert.deepEqual(await claudeDaily(), { '2026-12-01': 111, '2026-12-02': 7 });

  // A line still being written counts once it's complete.
  const next = reply('d', at(2026, 11, 3, 12), { output_tokens: 3 });
  fs.appendFileSync(file, next.slice(0, 40));
  assert.equal((await claudeDaily())['2026-12-03'], undefined);
  fs.appendFileSync(file, next.slice(40));
  assert.equal((await claudeDaily())['2026-12-03'], 3);
  // A replaced, shorter file is read again.
  fs.writeFileSync(file, reply('e', at(2026, 11, 4, 12), { output_tokens: 4 }));
  assert.deepEqual(await claudeDaily(), { '2026-12-02': 7, '2026-12-04': 4 });
});

test('Copilot credits per day', async () => {
  const folder = path.join(process.env.COPILOT_HOME, 'session-state', 's');
  fs.mkdirSync(folder, { recursive: true });
  const record = (id, nano) => `${JSON.stringify({ type: 'session.usage_record', id, timestamp: at(2026, 11, 2, 8).toISOString(), data: { usage: { copilotUsage: { totalNanoAiu: nano } } } })}\n`;
  fs.writeFileSync(path.join(folder, 'events.jsonl'), record('a', 5e8) + record('a', 5e8) + record('b', 1e9) + '{"type":"session.usage_record"}\n');
  // The limits and the graph ask at the same time.
  const both = { '2026-12-02': 1.5 };
  assert.deepEqual(await Promise.all([copilotDaily(), copilotDaily()]), [both, both]);
  fs.appendFileSync(path.join(folder, 'events.jsonl'), record('c', 2e9) + record('d', 1e9).repeat(9));
  assert.deepEqual(await copilotDaily(), { '2026-12-02': 4.5 });
});

const varint = (n) => {
  const out = [];
  for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128);
  return Buffer.from([...out, n]);
};
const number = (field, n) => Buffer.concat([varint(field * 8), varint(n)]);
const bytes = (field, data) => Buffer.concat([varint(field * 8 + 2), varint(data.length), data]);
const details = (time, sent, written) => Buffer.concat([
  bytes(1, number(1, Math.floor(time / 1000))),
  bytes(9, Buffer.concat([number(2, sent), number(3, written), number(5, 1e6)])),
]);

test('Antigravity tokens, and a format that changes', async () => {
  const folder = path.join(home, '.gemini', 'antigravity-cli', 'conversations');
  assert.deepEqual(await antigravityDaily(), {});
  fs.mkdirSync(folder, { recursive: true });
  const create = (name) => {
    const db = new DatabaseSync(path.join(folder, name));
    db.exec('PRAGMA journal_mode = WAL; CREATE TABLE steps (idx INTEGER, step_type INTEGER, metadata BLOB)');
    return { db, add: (i, type, data) => db.prepare('INSERT INTO steps VALUES (?, ?, ?)').run(i, type, data) };
  };
  const { db, add } = create('a.db');
  add(1, 15, details(at(2026, 11, 2, 23, 59), 200, 30));
  add(2, 15, details(at(2026, 11, 3, 0, 1), 1, 300_000));
  add(3, 14, Buffer.from('something else'));
  add(4, 15, null);
  add(5, 15, bytes(1, number(1, 1.8e9))); // Not finished.
  // Read while it's open and has newer data beside it, then again once closed.
  const expected = { '2026-12-02': 230, '2026-12-03': 300_001 };
  assert.deepEqual(await antigravityDaily(), expected);
  // After a checkpoint, the file beside it is written over without changing its size.
  db.exec('PRAGMA wal_checkpoint(PASSIVE)');
  add(6, 14, Buffer.alloc(9));
  assert.deepEqual(await antigravityDaily(), expected);
  const size = () => fs.statSync(path.join(folder, 'a.db-wal')).size;
  const was = size();
  await new Promise((r) => setTimeout(r, 20));
  add(7, 15, details(at(2026, 11, 4, 12), 4, 0));
  assert.equal(size(), was);
  expected['2026-12-04'] = 4;
  assert.deepEqual(await antigravityDaily(), expected);
  db.close();
  const before = fs.readdirSync(folder);
  assert.deepEqual(await antigravityDaily(), expected);
  assert.deepEqual(fs.readdirSync(folder), before); // Reading leaves nothing behind.

  // One damaged conversation doesn't hide the rest.
  fs.writeFileSync(path.join(folder, 'b.db'), 'not a database');
  assert.deepEqual(await antigravityDaily(), expected);
  fs.rmSync(path.join(folder, 'a.db'));
  await assert.rejects(antigravityDaily());
  fs.rmSync(path.join(folder, 'b.db'));
  for (const data of [bytes(9, Buffer.from([255])), details(5000, 1, 1), bytes(3, Buffer.from('x'))]) {
    const name = `${Math.random()}.db`;
    const changed = create(name);
    for (let i = 0; i < 3; i++) changed.add(i, 15, data);
    changed.db.close();
    await assert.rejects(antigravityDaily());
    fs.rmSync(path.join(folder, name));
  }
  assert.throws(() => protobuf(Buffer.from([10, 5, 1])));
});

test('daily totals outlive the logs', () => {
  const dir = fs.mkdtempSync(path.join(home, 'state-'));
  const store = { dir, write: (file, data) => fs.writeFileSync(file, JSON.stringify(data)) };
  new DailyTotals(store).add('claude', { '2026-12-01': 50, '2026-12-02': 5 });
  const history = new DailyTotals(store);
  history.add('claude', { '2026-12-01': 20, '2026-12-02': 8 }); // Some logs were deleted.
  assert.deepEqual(new DailyTotals(store).days('claude'), { '2026-12-01': 50, '2026-12-02': 8 });
  assert.deepEqual(history.days('agy'), {});
  fs.writeFileSync(path.join(dir, 'usage.json'), '{"tools":{"claude":{"x":1,"2026-12-01":"9","2026-12-03":2}}}');
  assert.deepEqual(new DailyTotals(store).days('claude'), { '2026-12-03': 2 });
  fs.writeFileSync(path.join(dir, 'usage.json'), 'damaged');
  assert.deepEqual(new DailyTotals(store).days('claude'), {});
});

test('the calendar has whole weeks from Monday, with no day missing or repeated', () => {
  const now = at(2026, 11, 15, 23, 50); // A Tuesday.
  const { weeks, months } = calendar({ '2026-12-15': 100, '2026-12-14': 1, '2026-12-07': 25 }, 53, now);
  const cells = weeks.flat();
  assert.equal(cells.length, 53 * 7);
  assert.equal(new Set(cells.map((c) => c.day)).size, cells.length);
  for (const week of weeks) assert.equal(new Date(`${week[0].day}T12:00`).getDay(), 1);
  assert.deepEqual(weeks.at(-1).map((c) => c.level), [1, 4, null, null, null, null, null]);
  assert.equal(weeks.at(-2)[0].level, 2);
  for (let i = 1; i < months.length; i++) assert.ok(months[i][0] - months[i - 1][0] >= 2);
  assert.equal(months.at(-1)[1], 'Dec');
  assert.equal(lastDays({ '2026-12-15': 1, '2026-12-09': 2, '2026-12-08': 4 }, 7, now), 3);
  assert.equal(dayOf(now), '2026-12-15');
});

test('amounts are short', () => {
  assert.deepEqual([0, 999, 1500, 9960, 999_499, 999_500, 4_000_000, 123_456_789].map((n) => showAmount(n, 'tokens')), ['0', '999', '1.5K', '10K', '999K', '1.0M', '4.0M', '123M']);
  assert.deepEqual([0, 0.001, 1.234, 12.3].map((n) => showAmount(n, 'credits')), ['0', '<0.01', '1.23', '12']);
});
