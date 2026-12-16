import fs from 'node:fs';
import path from 'node:path';
import { tidy } from '../../system/text.js';
import { yamlValue } from './history.js';
import { copilotHome } from './home.js';

export function copilotTalk({ conversation }) {
  const folder = path.join(copilotHome(), 'session-state', conversation);
  return {
    id: conversation,
    file: path.join(folder, 'events.jsonl'),
    mentions: /"(?:user|assistant)\.message"/,
    read({ type, data, timestamp }, talk) {
      if (type === 'user.message') talk.ask(data.content, Date.parse(timestamp));
      else if (type === 'assistant.message') talk.say(data.content, data.chunkIndex > 0);
      try {
        talk.title = tidy(yamlValue(fs.readFileSync(path.join(folder, 'workspace.yaml'), 'utf8'), 'name'));
      } catch { /* Not named yet. */ }
    },
  };
}
