import path from 'node:path';
import { readFrom } from '../shared/logs.js';
import { look, markdownIn } from '../shared/plans.js';
import { claudeHome, claudeProject } from './home.js';

// Where each Claude transcript was read up to, and the plan it mentioned last.
const transcripts = new Map();

/** Claude names a plan after its conversation. Other names are looked up in the transcript. */
export function claudePlans({ conversation, cwd }) {
  const plans = markdownIn(path.join(claudeHome(), 'plans'), (n) => n.includes(conversation));
  if (plans.length) return { plans };
  const transcript = path.join(claudeProject(cwd), `${conversation}.jsonl`);
  const seen = transcripts.get(transcript) ?? { size: 0, file: null };
  const added = readFrom(transcript, seen.size);
  if (added) {
    // Only whole lines count; the last one may still be being written.
    const end = added.data.lastIndexOf(10) + 1;
    for (const [, name] of added.data.toString('utf8', 0, end).matchAll(/"planFilePath":("(?:[^"\\]|\\.)*")/g)) {
      try {
        const file = JSON.parse(name);
        if (path.isAbsolute(file) && file.endsWith('.md')) seen.file = file;
      } catch { /* Not a path after all. */ }
    }
    seen.size = added.size - added.data.length + end;
    transcripts.set(transcript, seen);
  }
  return { plans: seen.file ? look(seen.file) : [] };
}
