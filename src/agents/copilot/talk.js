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
    mentions: /"(?:user\.message|assistant\.message|session\.usage_record)"/,
    read({ type, data, timestamp }, talk) {
      if (type === 'user.message') talk.ask(data.content, Date.parse(timestamp));
      else if (type === 'assistant.message') talk.say(data.content, data.chunkIndex > 0);
      else if (type === 'session.usage_record') {
        const { inputTokens, maxPromptTokens, interactionType } = data?.usage ?? {};
        if (interactionType === 'conversation-agent') talk.measure(inputTokens, maxPromptTokens);
        return;
      }
      try {
        talk.title = tidy(yamlValue(fs.readFileSync(path.join(folder, 'workspace.yaml'), 'utf8'), 'name'));
      } catch { /* Not named yet. */ }
    },
  };
}
