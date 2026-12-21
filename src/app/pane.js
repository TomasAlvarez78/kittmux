import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { findAgent } from '../agents/index.js';
import { detect } from '../terminal/detect.js';
import { resolveShell } from '../system/launch.js';
import { nameFrom } from '../agents/shared/names.js';
import { Session } from '../terminal/session.js';
import { cleanName } from '../system/text.js';
import { Talk } from '../agents/shared/talk.js';
import { resolveTool } from '../system/tools.js';

const CHECK_DELAY = 150; // Wait for a burst of output to settle before reading the screen.
const IDLE_DELAY = 1000; // Spinners vanish between redraws, so idle must last this long.
const QUICK_EXIT = 15_000; // A resume that fails within this time falls back to a new conversation.

/**
 * One pane: what it runs, where, and how it's doing. Emits 'change' when it needs
 * redrawing, 'waiting' and 'done' on those status changes, 'ready' when it finished while focused, 'finished' when its program
 * ended normally, 'restarted' after a failed resume, 'switched' when the user changed to
 * another conversation inside it, and 'clipboard'.
 */
export class Pane extends EventEmitter {
  #timer = null;
  #idleSince = null;
  #prompted = false;
  #top = null;
  #started = 0;
  #first = null; // The conversation its program was started with.

  constructor({ id, agent = null, cwd, conversation = null, exact = false, label = '' }) {
    super();
    this.id = id;
    this.agent = agent && findAgent(agent);
    this.cwd = cwd;
    this.conversation = conversation;
    this.exact = exact === true; // Chosen from the history, so it's the tool's own id.
    this.label = typeof label === 'string' ? cleanName(label) : ''; // The name the user gave it.
    this.topic = ''; // The name kittmux gave it. Not saved, because it comes from the conversation.
    this.context = null; // The percent of its context window shown, kept here because the Prompts tab reads the same talk.
    this.talk = new Talk();
    this.session = null;
    this.since = 0; // When its conversation started, or 0 if it continues an older one.
    this.status = this.agent ? 'unknown' : 'shell';
    this.statusSince = Date.now(); // When it last stopped, asked or started working.
    this.focused = false;
    this.message = null; // Shown instead of a running program.
    this.scroll = 0;
    this.selection = null;
  }

  get name() {
    return this.agent?.name ?? 'Shell';
  }

  /** What it's called on screen: its name, what it's about or the tool. */
  get title() {
    return this.label || this.topic || this.name;
  }

  /**
   * Finds out what its conversation is about, or forgets it with `on` false, and how full its context is.
   * Returns whether either changed.
   */
  findTopic(on, shared) {
    const { topic, context } = this;
    // With two Antigravity sessions in one folder, there's no telling which conversation is whose.
    const named = on && this.agent?.talk && !(shared && !this.exact && this.agent.sharedHint);
    if (this.session && (named || this.agent?.context)) {
      this.follow();
      this.talk.refresh(this);
    }
    if (!named) this.topic = '';
    else if (this.session) this.topic = this.talk.title || nameFrom(this.talk.prompts.map((p) => p.text));
    this.context = this.agent?.context ? this.talk.context : null;
    return this.topic !== topic || this.context !== context;
  }

  get folder() {
    return path.basename(this.cwd) || this.cwd;
  }

  saved() {
    return { id: this.id, agent: this.agent?.id ?? null, cwd: this.cwd, conversation: this.conversation, ...(this.exact && { exact: true }), ...(this.label && { label: this.label }) };
  }

  /** Starts the program. With `resume`, continues the saved conversation where possible. */
  start({ cols, rows, colors, resume = false, shared = false }) {
    this.options = { cols, rows, colors };
    this.message = null;
    this.scroll = 0;
    this.status = this.agent ? 'unknown' : 'shell';
    this.statusSince = Date.now();
    this.#prompted = false;
    this.#idleSince = null;
    try {
      if (!fs.statSync(this.cwd, { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error(`Folder not found: ${this.cwd}`);
      }
      const command = this.#command(resume, shared);
      const started = this.#started = Date.now();
      this.#first = this.conversation;
      const session = new Session({ ...command, cwd: this.cwd, cols, rows, colors });
      this.session = session;
      session.on('output', () => {
        this.#keepPlace();
        this.#scheduleCheck();
        this.emit('change');
      });
      session.on('title', () => this.#scheduleCheck());
      session.on('clipboard', (data) => this.emit('clipboard', data));
      session.on('exit', (code) => {
        if (this.session === session) this.#ended(code, resume && Date.now() - started < QUICK_EXIT);
      });
    } catch (error) {
      this.#fail(error.message);
    }
  }

  #command(resume, shared) {
    if (!this.agent) return resolveShell();
    let args;
    if (resume) args = this.agent.resume(this.conversation, shared, this.exact);
    else {
      this.exact = false;
      this.conversation = randomUUID();
      args = this.agent.start(this.conversation);
    }
    this.since = resume && args.length ? 0 : Date.now();
    const command = resolveTool(this.agent.command, args);
    if (!command) throw new Error(`${this.name} wasn't found. If it's installed, set where it is in Settings`);
    return command;
  }

  /** Notices when the user changed to another conversation, for example with /resume or /clear. */
  follow() {
    const { session } = this;
    if (!this.agent?.current || !session || session.exitCode !== null) return;
    const id = this.agent.current(session.pty.pid, this.#started, this.#first);
    if (!id || id === this.conversation) return;
    this.conversation = id;
    this.since = 0;
    this.emit('switched');
  }

  #ended(code, resumeFailed) {
    this.#cancelCheck();
    // A shell exits with the status of its last command, so any code is normal once it was used.
    if (code === 0 || (!this.agent && this.#prompted)) {
      this.emit('finished');
    } else if (resumeFailed) {
      // Usually the conversation was never saved because nothing was typed in it.
      this.select(null);
      this.session.term.dispose();
      this.start(this.options);
      this.emit('restarted');
    } else {
      const last = this.session.screen().split('\n').filter((l) => l.trim()).slice(-8).join('\n');
      this.#fail(`${this.name} ended with code ${code}`, last);
    }
  }

  #fail(message, detail = '') {
    this.select(null);
    this.session?.term.dispose();
    this.session = null;
    this.message = { title: message, detail };
    this.status = 'ended';
    this.emit('change');
  }

  resize(cols, rows) {
    const { term } = this.session ?? {};
    if (term && (term.cols !== cols || term.rows !== rows)) this.select(null); // Lines are about to move.
    this.options = { ...this.options, cols, rows };
    this.session?.resize(cols, rows);
  }

  select(selection) {
    this.selection?.dispose();
    this.selection = selection;
  }

  write(data) {
    this.scroll = 0;
    this.select(null);
    this.#prompted = true;
    this.session?.write(data);
  }

  scrollBy(lines) {
    const { term } = this.session ?? {};
    const { baseY = 0, cursorY = 0 } = term?.buffer.active ?? {};
    this.scroll = Math.min(baseY, Math.max(0, this.scroll + lines));
    // Mark the top line in view, so it can be found again when lines are added or dropped.
    this.#top?.dispose();
    this.#top = this.scroll ? term.registerMarker(-this.scroll - cursorY) : null;
  }

  /** While scrolled back, stays on the same lines as new ones arrive. */
  #keepPlace() {
    if (!this.scroll || !this.#top) return;
    const { baseY } = this.session.term.buffer.active;
    // The marker is at -1 once its line has been dropped. Show the oldest line then.
    this.scroll = Math.min(baseY, Math.max(0, baseY - Math.max(0, this.#top.line)));
  }

  focus(focused) {
    this.focused = focused;
    if (focused && this.status === 'done') this.status = 'idle'; // It stopped when it was done, so keep that time.
  }

  #scheduleCheck(delay = CHECK_DELAY) {
    if (!this.agent || this.#timer) return;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#check();
    }, delay);
  }

  #check() {
    const { session } = this;
    if (!session || session.exitCode !== null) return;
    this.follow();
    const { state } = detect(this.agent.rules, {
      screen: session.screen(), title: session.title, progress: session.progress,
    });
    if (state === null) return;
    if (state === 'idle' && this.status === 'working') {
      this.#idleSince ??= Date.now();
      const left = this.#idleSince + IDLE_DELAY - Date.now();
      if (left > 0) {
        this.#scheduleCheck(left);
        return;
      }
    }
    this.#idleSince = null;
    let next = state;
    const finished = state === 'idle' && this.#prompted && ['working', 'waiting'].includes(this.status);
    if (state === 'idle' && !this.focused) {
      if (finished || this.status === 'done') next = 'done';
    }
    if (next === this.status) return;
    this.status = next;
    this.statusSince = Date.now();
    if (next === 'waiting' || next === 'done') this.emit(next);
    else if (finished) this.emit('ready');
    this.emit('change');
  }

  #cancelCheck() {
    clearTimeout(this.#timer);
    this.#timer = null;
  }

  async close() {
    this.#cancelCheck();
    this.select(null);
    const { session } = this;
    this.session = null; // Marks the coming exit as expected.
    await session?.close();
  }
}
