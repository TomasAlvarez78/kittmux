import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.join(import.meta.dirname, '..', '..');

/** What kittmux exits with when it wants to be started again. */
export const RESTART = 75;

const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

/** Watches kittmux's own code on this computer. It never downloads anything. */
export class Updates {
  #running;
  #last;

  constructor(root = ROOT) {
    this.root = root;
    this.ready = false; // Whether there's another version to start.
    this.#running = this.#last = this.#stamp();
    this.dependencies = this.#dependencies();
  }

  #stamp() {
    const files = ['bin', 'src'].flatMap((folder) => {
      try {
        return fs.readdirSync(path.join(this.root, folder), { recursive: true }).map((n) => path.join(folder, n));
      } catch {
        return [];
      }
    }).filter((n) => n.endsWith('.js')).sort();
    return ['package.json', 'package-lock.json', ...files].map((name) => {
      const stat = fs.statSync(path.join(this.root, name), { throwIfNoEntry: false });
      return `${name} ${stat?.mtimeMs} ${stat?.size}`;
    }).join('\n');
  }

  /** The versions asked for. The version of kittmux itself doesn't matter. */
  #dependencies() {
    try {
      return JSON.stringify(JSON.parse(read(path.join(this.root, 'package.json'))).dependencies);
    } catch {
      return '';
    }
  }

  /** Looks at the files. Returns whether `ready` changed. They must be the same twice, so it doesn't catch them half written. */
  look() {
    const stamp = this.#stamp();
    const settled = stamp === this.#last;
    this.#last = stamp;
    const before = this.ready;
    if (settled) this.ready = stamp !== this.#running;
    return this.ready !== before;
  }

  /** Why the new code can't be started, or ''. */
  async problem() {
    const wanted = this.#dependencies();
    if (wanted !== this.dependencies) {
      const missing = Object.entries(JSON.parse(wanted || '{}')).some(([name, version]) => {
        try {
          return JSON.parse(read(path.join(this.root, 'node_modules', name, 'package.json'))).version !== version;
        } catch {
          return true;
        }
      });
      if (missing) return 'The new version needs other packages. Run "npm ci" in kittmux\'s folder first';
    }
    // Loads everything without starting it.
    const files = ['app/app', 'app/doctor', 'app/state', 'system/settings'].map((f) => pathToFileURL(path.join(this.root, 'src', `${f}.js`)).href);
    const code = `for (const f of ${JSON.stringify(files)}) await import(f);process.exit(0)`;
    const why = await this.#fails(['--check', path.join(this.root, 'bin', 'kittmux.js')])
      || await this.#fails(['--input-type=module', '-e', code]);
    return why && `The new version has a mistake, so this one keeps running: ${why}`;
  }

  /** Runs Node, and returns its error or ''. */
  #fails(args) {
    return new Promise((resolve) => {
      execFile(process.execPath, args, { timeout: 20_000, windowsHide: true, cwd: this.root }, (error, _, stderr) => {
        resolve(error ? /^(\w*Error.*)$/m.exec(stderr)?.[1] ?? 'it doesn\'t start' : '');
      });
    });
  }
}
