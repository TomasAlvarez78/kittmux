import { antigravity } from './antigravity/index.js';
import { claude } from './claude/index.js';
import { codex } from './codex/index.js';
import { copilot } from './copilot/index.js';

/**
 * AI tools kittmux knows. Each has its own folder, and rules.js there says how to tell what it's
 * doing from its screen. Where installers put it is in system/tools.js. What it can't do is left out:
 *   start(id)             arguments for a new conversation
 *   resume(id, shared, exact)  arguments to continue one; `shared` means another pane has the
 *                         same tool and folder, so "latest conversation" would be ambiguous;
 *                         `exact` means `id` is surely the tool's own id for it
 *   talk(session)         where what was said in a conversation is, and how to read it (see shared/talk.js)
 *   context               its log also says how much of the context window is used
 *   history()             its recent conversations (see shared/history.js)
 *   current(pid, since, first)  the conversation a running one is in now, or null if it isn't known;
 *                         `first` is the one it was started with
 *   help, expects         let doctor confirm the installed version has those flags
 *   newline               what makes it add a line to the message instead of sending it
 *   plans(session)        finds its plans: { plans: [{ file, changed }], note }, newest first
 *   usage()               reads how much of its limits was used (see shared/usage.js)
 *   daily(), unit         reads how much was used per day, and in what (see shared/daily.js)
 */
export const agents = [claude, copilot, codex, antigravity];

export const findAgent = (id) => agents.find((a) => a.id === id || (id && a.alias === id)) ?? null;
