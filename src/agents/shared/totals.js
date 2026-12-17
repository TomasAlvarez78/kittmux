import fs from 'node:fs';
import path from 'node:path';
import { dayOf } from './daily.js';

/** Keeps the daily totals, because the tools delete old logs. */
export class DailyTotals {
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
