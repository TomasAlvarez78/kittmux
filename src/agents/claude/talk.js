import path from 'node:path';
import { tidy } from '../../system/text.js';
import { claudeProject } from './home.js';

const textOf = (content) => {
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => c.text).join('\n\n') : '';
};

export function claudeTalk({ conversation, cwd }) {
  return {
    id: conversation,
    file: path.join(claudeProject(cwd), `${conversation}.jsonl`),
    mentions: /"type":"(?:user|assistant|ai-title|custom-title)"/,
    read(o, talk) {
      if (o.type === 'custom-title') talk.named = talk.title = tidy(o.customTitle);
      else if (o.type === 'ai-title') talk.title = talk.named || tidy(o.aiTitle);
      else if (o.isSidechain) return; // Work of a helper.
      else if (o.type === 'assistant') talk.say(textOf(o.message?.content));
      else if (o.type === 'user' && !o.isMeta && !o.isCompactSummary) {
        const { content } = o.message ?? {};
        if (Array.isArray(content) && content.some((c) => c?.type === 'tool_result')) return;
        const text = textOf(content);
        // Newer versions say who wrote it. Otherwise, these are notes of Claude's own.
        if (o.origin ? o.origin.kind === 'human' : !/^\s*(<|\[Request interrupted)/.test(text)) talk.ask(text, Date.parse(o.timestamp));
      }
    },
  };
}
