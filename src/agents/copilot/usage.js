import path from 'node:path';
import { readLogs } from '../shared/daily.js';
import { lastDays, showAmount } from '../shared/totals.js';
import { copilotHome } from './home.js';

/** Copilot counts in credits. */
export function copilotDaily() {
  return readLogs(path.join(copilotHome(), 'session-state'), (n) => path.basename(n) === 'events.jsonl', (line) => {
    if (!line.includes('"session.usage_record"')) return null;
    const { type, id, timestamp, data } = JSON.parse(line);
    if (type !== 'session.usage_record') return null;
    return [data.usage.accounting?.usageId ?? id ?? timestamp, timestamp, data.usage.copilotUsage.totalNanoAiu / 1e9];
  });
}

/** Copilot has no command for this, so these are the credits in its logs on this computer. */
export async function copilotUsage(now = Date.now()) {
  const days = await copilotDaily();
  const row = (label, n) => ({ label, text: `${showAmount(lastDays(days, n, now), 'credits')} credits` });
  return [{ name: 'Copilot · this computer only', rows: [row('Today', 1), row('7 days', 7)] }];
}
