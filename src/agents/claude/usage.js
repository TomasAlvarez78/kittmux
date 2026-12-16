import path from 'node:path';
import { count, readLogs } from '../shared/daily.js';
import { run } from '../shared/usage.js';
import { claudeHome } from './home.js';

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

export function claudeDaily() {
  return readLogs(path.join(claudeHome(), 'projects'), (n) => n.endsWith('.jsonl'), (line) => {
    if (!line.includes('"usage"')) return null;
    const { type, timestamp, requestId, message } = JSON.parse(line);
    if (type !== 'assistant' || !message.id) return null;
    const { input_tokens: input, output_tokens: output, cache_creation_input_tokens: stored } = message.usage;
    return [`${message.id} ${requestId}`, timestamp, count(input) + count(stored) + count(output)];
  });
}
