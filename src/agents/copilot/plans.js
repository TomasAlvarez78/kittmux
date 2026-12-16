import path from 'node:path';
import { look } from '../shared/plans.js';
import { copilotHome } from './home.js';

/** Copilot keeps one plan in each session's folder. */
export function copilotPlans({ conversation }) {
  return { plans: look(path.join(copilotHome(), 'session-state', conversation, 'plan.md')) };
}
