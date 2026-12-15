import { Session } from './session.js';

/** Runs one command full-screen, passing input and output straight through. */
export async function runSingle(command) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY || !stdout.isTTY) throw new Error('kittmux needs an interactive terminal');

  const session = new Session({
    ...command, cols: stdout.columns, rows: stdout.rows, answerQueries: false,
  });
  const onResize = () => session.resize(stdout.columns, stdout.rows);
  const onSignal = () => session.close();
  const signals = ['SIGHUP', 'SIGTERM', 'SIGINT'];

  session.on('data', (data) => stdout.write(data));
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  const onInput = (data) => session.write(data);
  stdin.on('data', onInput);
  stdout.on('resize', onResize);
  for (const s of signals) process.on(s, onSignal);
  try {
    return await session.exited;
  } finally {
    for (const s of signals) process.off(s, onSignal);
    stdout.off('resize', onResize);
    stdin.off('data', onInput);
    stdin.setRawMode(false);
    stdin.pause();
    // Undo modes a killed program may have left on: alt screen, mouse, paste, hidden cursor.
    stdout.write('\x1b[?1049l\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?25h\x1b[0m');
  }
}
