import path from 'node:path';
import { markdownIn } from '../shared/plans.js';
import { antigravityConversation } from './history.js';
import { antigravityHome } from './home.js';

/** Antigravity keeps plans by conversation. */
export function antigravityPlans(session) {
  const id = antigravityConversation(session);
  return {
    plans: id ? markdownIn(path.join(antigravityHome(), 'brain', id), (n) => /plan/i.test(n)) : [],
    note: session.shared && !session.exact && id ? 'Two Antigravity sessions share this folder, so this is the one used last' : '',
  };
}
