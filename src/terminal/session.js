import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { terminate } from '../system/platform.js';

// Loaded on first use so doctor can report a blocked or missing native addon.
const require = createRequire(import.meta.url);

// Stop reading from a program that prints faster than its output can be processed.
const PAUSE_ABOVE = 1_000_000;
const RESUME_BELOW = 200_000;

/**
 * One program in a pseudo-terminal plus a headless terminal tracking its screen.
 * Emits 'output' (screen updated), 'title', 'clipboard' and 'exit'.
 */
export class Session extends EventEmitter {
  #pending = 0;
  #paused = false;

  constructor({ file, args = [], cwd = process.cwd(), cols = 80, rows = 24, env = process.env, scrollback = 5000, colors = {} }) {
    super();
    const { Terminal } = require('@xterm/headless');
    const { Unicode11Addon } = require('@xterm/addon-unicode11');
    const pty = require('node-pty');

    this.title = '';
    this.progress = '';
    this.cursorVisible = true;
    this.sgrMouse = false;
    this.exitCode = null;
    const term = new Terminal({ cols, rows, scrollback, allowProposedApi: true });
    this.term = term;
    term.loadAddon(new Unicode11Addon());
    term.unicode.activeVersion = '11'; // Emoji are two columns wide, as in current terminals.

    const { TERM_PROGRAM_VERSION, ...rest } = env;
    this.pty = pty.spawn(file, args, {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env: { ...rest, TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'kittmux' },
    });
    this.#watchTerminal(colors);

    this.pty.onData((data) => {
      this.#pending += data.length;
      if (!this.#paused && this.#pending > PAUSE_ABOVE) {
        this.#paused = true;
        this.pty.pause();
      }
      term.write(data, () => {
        this.#pending -= data.length;
        if (this.#paused && this.#pending < RESUME_BELOW) {
          this.#paused = false;
          this.pty.resume();
        }
        this.emit('output');
      });
    });
    this.exited = new Promise((resolve) => {
      this.pty.onExit(({ exitCode, signal }) => {
        this.exitCode = signal ? 128 + signal : exitCode;
        // Let the headless terminal finish parsing before anyone reads the screen.
        term.write('', () => {
          resolve(this.exitCode);
          this.emit('exit', this.exitCode);
        });
      });
    });
  }

  #watchTerminal(colors) {
    const { term } = this;
    const { parser } = term;
    term.onData((reply) => this.write(reply)); // Answers to queries such as cursor position.
    term.onTitleChange((title) => {
      this.title = title;
      this.emit('title', title);
    });
    for (const [final, on] of [['h', true], ['l', false]]) {
      parser.registerCsiHandler({ prefix: '?', final }, (params) => {
        if (params.includes(25)) this.cursorVisible = on;
        if (params.includes(1006)) this.sgrMouse = on; // Which mouse format it wants.
        return false; // The terminal still handles it.
      });
    }
    // Progress reports (OSC 9;4) help detect status.
    parser.registerOscHandler(9, (data) => {
      if (data.startsWith('4;')) this.progress = data;
      return true;
    });
    // Copying to the clipboard is passed on. Reading it is not.
    parser.registerOscHandler(52, (data) => {
      if (/^[a-z0-9]*;[A-Za-z0-9+/=]+$/.test(data)) this.emit('clipboard', data);
      return true;
    });
    // Tools ask for the colours to choose between light and dark themes.
    for (const code of [10, 11]) {
      parser.registerOscHandler(code, (data) => {
        if (data === '?' && colors[code]) this.write(`\x1b]${code};${colors[code]}\x1b\\`);
        return true;
      });
    }
  }

  write(data) {
    if (this.exitCode === null) this.pty.write(data);
  }

  resize(cols, rows) {
    if (cols === this.term.cols && rows === this.term.rows) return;
    this.term.resize(cols, rows);
    if (this.exitCode === null) this.pty.resize(cols, rows);
  }

  /** The visible screen as plain text, one line per row. */
  screen() {
    const buffer = this.term.buffer.active;
    const lines = [];
    for (let y = 0; y < this.term.rows; y++) {
      lines.push(buffer.getLine(buffer.baseY + y)?.translateToString(true) ?? '');
    }
    return lines.join('\n').trimEnd();
  }

  /** Scrollback and screen as plain text, with wrapped lines joined. */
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
