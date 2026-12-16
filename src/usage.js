import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { resolveCommand } from './launch.js';

const TIMEOUT = 20_000;
const MAX_OUTPUT = 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;

const running = new Set();

/** Ends whatever is still being asked, when kittmux quits. */
export function stopUsage() {
  for (const child of running) child.kill('SIGKILL');
}

/** Runs a tool and returns what it prints. */
function run(command, args, timeout = TIMEOUT) {
  const found = resolveCommand(command, args);
  if (!found) return Promise.reject(new Error('not installed'));
  // For a .cmd file on Windows, the arguments are one ready-made string.
  const verbatim = typeof found.args === 'string';
  return new Promise((resolve, reject) => {
    const child = spawn(found.file, verbatim ? [found.args] : found.args, {
      cwd: os.homedir(), stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, windowsVerbatimArguments: verbatim,
    });
    running.add(child);
    child.on('exit', () => running.delete(child));
    let out = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      child.stdout.destroy();
      reject(new Error('no answer'));
    }, timeout);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (data) => {
      if (out.length < MAX_OUTPUT) out += data;
    });
    child.on('error', (error) => {
      running.delete(child);
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
}

/*
 * Each reader returns groups: [{ name, rows }]. A row is { label, used, resets }, where `used`
 * goes from 0 to 1, or { label, text }.
 */

/** Reads the text of Claude's /usage. */
export function parseClaude(output) {
  const { result } = JSON.parse(output);
  const rows = [];
  for (const line of String(result).split('\n')) {
    const limit = /^Current (session|week)(?: \((.+?)\))?: (\d+(?:\.\d+)?)% used(.*)$/.exec(line);
    if (limit) {
      const [, window, models, used, rest] = limit;
      const label = window === 'session' ? '5 hours' : `Week${models && models !== 'all models' ? ` (${models})` : ''}`;
      rows.push({ label, used: Math.min(1, Number(used) / 100), resets: /· resets (.+?)(?: \([^()]*\))?$/.exec(rest)?.[1] ?? '' });
    }
    const recent = /^Last (24h|7d) · (.+)$/.exec(line);
    if (recent) rows.push({ label: recent[1] === '24h' ? '24 hours' : '7 days', text: recent[2] });
  }
  if (!rows.length) throw new Error('unknown format');
  return [{ name: 'Claude Code', rows }];
}

/** Safe mode keeps this from running the user's hooks and plugins. It sends nothing to a model. */
export async function claudeUsage() {
  return parseClaude(await run('claude', ['--safe-mode', '-p', '/usage', '--output-format', 'json', '--no-session-persistence']));
}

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

/** Adds up the credits in Copilot's own logs, which cover this computer only. */
export async function copilotUsage(now = Date.now()) {
  const home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  const sessions = path.join(home, 'session-state');
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const seen = new Set();
  let today = 0;
  let week = 0;
  let names = [];
  try {
    names = await fs.promises.readdir(sessions);
  } catch { /* Not used yet. */ }
  for (const name of names) {
    const file = path.join(sessions, name, 'events.jsonl');
    const stat = await fs.promises.stat(file).catch(() => null);
    if (!stat?.isFile() || stat.mtimeMs < now - 7 * DAY) continue;
    const input = fs.createReadStream(file);
    const lines = readline.createInterface({ input, crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line.includes('"session.usage_record"')) continue;
      try {
        const { type, id, timestamp, data } = JSON.parse(line);
        const credits = data.usage.copilotUsage.totalNanoAiu / 1e9;
        const time = Date.parse(timestamp);
        const key = data.usage.accounting?.usageId ?? id;
        if (type !== 'session.usage_record' || !Number.isFinite(credits) || !(time >= now - 7 * DAY) || (key && seen.has(key))) continue;
        seen.add(key);
        week += credits;
        if (time >= midnight) today += credits;
      } catch { /* Still being written, or without credits. */ }
    }
  }
  const show = (n) => `${n === 0 ? 0 : n < 0.01 ? '<0.01' : n.toFixed(n < 10 ? 2 : 0)} credits`;
  return [{ name: 'Copilot · this computer only', rows: [{ label: 'Today', text: show(today) }, { label: '7 days', text: show(week) }] }];
}
