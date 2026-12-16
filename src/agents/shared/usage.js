import { spawn } from 'node:child_process';
import os from 'node:os';
import { copilotDaily, lastDays, showAmount } from './activity.js';
import { resolveTool } from '../../system/tools.js';

const TIMEOUT = 20_000;
const MAX_OUTPUT = 1024 * 1024;

const running = new Set();

/** Ends whatever is still being asked, when kittmux quits. */
export function stopUsage() {
  for (const child of running) child.kill('SIGKILL');
}

/** Runs a tool and returns what it prints. */
function run(command, args, timeout = TIMEOUT) {
  const found = resolveTool(command, args);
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

/** Copilot has no command for this, so these are the credits in its logs on this computer. */
export async function copilotUsage(now = Date.now()) {
  const days = await copilotDaily();
  const row = (label, n) => ({ label, text: `${showAmount(lastDays(days, n, now), 'credits')} credits` });
  return [{ name: 'Copilot · this computer only', rows: [row('Today', 1), row('7 days', 7)] }];
}
