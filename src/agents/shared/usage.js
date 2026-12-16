import { spawn } from 'node:child_process';
import os from 'node:os';
import { resolveTool } from '../../system/tools.js';

const TIMEOUT = 20_000;
const MAX_OUTPUT = 1024 * 1024;

const running = new Set();

/** Ends whatever is still being asked, when kittmux quits. */
export function stopUsage() {
  for (const child of running) child.kill('SIGKILL');
}

/** Runs a tool and returns what it prints. */
export function run(command, args, timeout = TIMEOUT) {
  const found = resolveTool(command, args);
  if (!found) return Promise.reject(new Error('not installed'));
  // For a .cmd file on Windows, the arguments are one ready-made string.
  const verbatim = typeof found.args === 'string';
  return new Promise((resolve, reject) => {
    const child = spawn(found.file, verbatim ? [found.args] : found.args, {
      cwd: os.homedir(), stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, windowsVerbatimArguments: verbatim,
    });
    running.add(child);
    child.on('exit', () => running.delete(child));
    let out = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      child.stdout.destroy();
      reject(new Error('no answer'));
    }, timeout);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (data) => {
      if (out.length < MAX_OUTPUT) out += data;
    });
    child.on('error', (error) => {
      running.delete(child);
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
}

/*
 * Each reader returns groups: [{ name, rows }]. A row is { label, used, resets }, where `used`
 * goes from 0 to 1, or { label, text }.
 */
