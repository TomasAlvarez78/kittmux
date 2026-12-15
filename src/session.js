import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { terminate } from './platform.js';

// Loaded on first use so doctor can report a blocked or missing native addon.
const require = createRequire(import.meta.url);

/**
 * One pane: a process in a pseudo-terminal plus a headless terminal tracking its screen.
 * Emits 'data' (raw output), 'title' and 'exit'.
 */
export class Session extends EventEmitter {
  constructor({ file, args = [], cwd = process.cwd(), cols = 80, rows = 24, env = process.env, scrollback = 5000, answerQueries = true }) {
    super();
    const { Terminal } = require('@xterm/headless');
    const pty = require('node-pty');

    this.title = '';
    this.exitCode = null;
    this.term = new Terminal({ cols, rows, scrollback, allowProposedApi: true });
    this.term.onTitleChange((title) => {
      this.title = title;
      this.emit('title', title);
    });
    this.pty = pty.spawn(file, args, {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env: { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
    });
    // Programs ask the terminal for things like cursor position. Turn this off when
    // a real terminal is already seeing the output and answering.
    if (answerQueries) this.term.onData((reply) => this.write(reply));

    this.pty.onData((data) => {
      this.term.write(data);
      this.emit('data', data);
    });
    this.exited = new Promise((resolve) => {
      this.pty.onExit(({ exitCode }) => {
        this.exitCode = exitCode;
        // Let the headless terminal finish parsing before anyone reads the screen.
        this.term.write('', () => {
          resolve(exitCode);
          this.emit('exit', exitCode);
        });
      });
    });
  }

  write(data) {
    if (this.exitCode === null) this.pty.write(data);
  }

  resize(cols, rows) {
    this.term.resize(cols, rows);
    if (this.exitCode === null) this.pty.resize(cols, rows);
  }

  /** Scrollback and screen as plain text. */
  text() {
    const buffer = this.term.buffer.active;
    let out = '';
    for (let y = 0; y < buffer.length; y++) {
      const line = buffer.getLine(y);
      if (y > 0 && !line.isWrapped) out += '\n';
      out += line.translateToString(!buffer.getLine(y + 1)?.isWrapped);
    }
    return out.trimEnd();
  }

  async close() {
    if (this.exitCode === null) await terminate(this.pty, this.exited);
    this.term.dispose();
  }
}
