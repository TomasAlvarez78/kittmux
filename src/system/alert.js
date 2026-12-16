import { spawn } from 'node:child_process';
import { findExecutable } from './launch.js';

/** How this terminal shows notifications: [(id, title, body) => escape codes, whether it surely can]. */
function notifier(env) {
  // kitty's own kind. A click brings its window to the front.
  if (env.KITTY_WINDOW_ID || env.TERM === 'xterm-kitty') {
    return [(id, title, body) => `\x1b]99;i=${id}:d=0;${title}\x1b\\\x1b]99;i=${id}:p=body;${body}\x1b\\`, true];
  }
  if (env.TERM_PROGRAM === 'iTerm.app') return [(id, title, body) => `\x1b]9;${title} · ${body}\x07`, true];
  const common = (id, title, body) => `\x1b]777;notify;${title};${body}\x1b\\`;
  if (['ghostty', 'WezTerm'].includes(env.TERM_PROGRAM)) return [common, true];
  // Windows Terminal has them from version 1.26, but doesn't say which version it is.
  return env.WT_SESSION ? [common, false] : [null, false];
}

const SOUNDS = { waiting: 'Ping', done: 'Glass' };

/**
 * Makes a sound when a session needs the user or has finished. macOS plays one of its own sounds,
 * because terminals there often mute the bell. Other systems get the terminal's bell.
 * Notifications are shown by the terminal, so nothing else has to run.
 */
export class Alerts {
  #playing = null;

  constructor(stdout, { platform = process.platform, env = process.env } = {}) {
    this.stdout = stdout;
    this.notifier = notifier(env);
    this.player = platform === 'darwin' ? findExecutable('afplay', { platform }) : null;
  }

  /** `kind` is 'waiting' or 'done'. Alerts at the same moment make one sound, and 'waiting' matters most. */
  play(kind) {
    if (!this.player) {
      this.#bell();
      return;
    }
    if (this.#playing === kind || this.#playing === 'waiting') return;
    this.#playing = kind;
    this.child?.kill(); // Cuts short the sound for finishing.
    const child = spawn(this.player, [`/System/Library/Sounds/${SOUNDS[kind]}.aiff`], { stdio: 'ignore' });
    this.child = child;
    const end = (ok) => {
      if (this.child !== child) return;
      this.child = null;
      this.#playing = null;
      if (!ok) this.#bell();
    };
    child.on('error', () => end(false));
    child.on('exit', (code) => end(code === 0));
    child.unref();
  }

  /**
   * Shows a desktop notification. A later one with the same `id` replaces it. Where the terminal
   * may not have them, the bell rings instead, unless it `rang` already.
   */
  notify({ id, title, body, rang = false }) {
    const clean = (text) => text.replace(/[\p{Cc};]/gu, ' ');
    const [send, certain] = this.notifier;
    if (send) this.stdout.write(send(id, clean(title), clean(body)));
    if (!certain && !(rang && !this.player)) this.#bell();
  }

  #bell() {
    this.stdout.write('\x07');
  }
}
