import path from 'node:path';
import { antigravityConversation } from './history.js';
import { antigravityHome } from './home.js';

/** Antigravity's history has only what the user wrote. */
export function antigravityTalk(session) {
  const id = antigravityConversation(session);
  return id && {
    id,
    file: path.join(antigravityHome(), 'history.jsonl'),
    hasAnswers: false,
    mentions: new RegExp(id),
    read(o, talk) {
      if (o.conversationId === id && o.type !== 'slash_command') talk.ask(o.display, o.timestamp);
    },
  };
}
