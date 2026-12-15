import { spawn } from 'node:child_process';
import { findExecutable } from './launch.js';

const SOUNDS = { waiting: 'Ping', done: 'Glass' };

/**
 * Makes a sound when a session needs the user or has finished. macOS plays one of its own sounds,
 * because terminals there often mute the bell. Other systems get the terminal's bell.
 */
export class Alerts {
  #playing = null;

  constructor(stdout, { platform = process.platform } = {}) {
    this.stdout = stdout;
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
    const child = spawn(this.player, [`/System/Library/Sounds/${SOUNDS[kind]}.aiff`], { stdio: 'ignore' });
    const end = (ok) => {
      if (this.#playing === kind) this.#playing = null;
      if (!ok) this.#bell();
    };
    child.on('error', () => end(false));
    child.on('exit', (code) => end(code === 0));
    child.unref();
  }

  #bell() {
    this.stdout.write('\x07');
  }
}
