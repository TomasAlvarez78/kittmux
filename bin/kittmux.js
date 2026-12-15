#!/usr/bin/env node
const HELP = `kittmux: run AI coding sessions in one terminal

Usage:
  kittmux                 Open your shell
  kittmux <tool>          Open claude, copilot, codex or gemini
  kittmux doctor          Check that kittmux works on this computer
  kittmux doctor --keys   Show what each key press sends

Split panes, the status sidebar and restore are not built yet.`;

async function main([command, ...rest]) {
  if (Number(process.versions.node.split('.')[0]) < 24) {
    throw new Error(`kittmux needs Node 24 or newer; this is ${process.version}`);
  }
  if (command === '--help' || command === '-h') {
    console.log(HELP);
    return 0;
  }
  if (command === 'doctor') {
    const { doctor, probeKeys } = await import('../src/doctor.js');
    return rest.includes('--keys') ? probeKeys() : doctor();
  }
  const { agents } = await import('../src/agents/index.js');
  const { resolveCommand, resolveShell } = await import('../src/launch.js');
  const { runSingle } = await import('../src/single.js');
  if (!command) return runSingle(resolveShell());
  const agent = agents.find((a) => a.id === command);
  if (!agent) throw new Error(`Unknown command: ${command}\n\n${HELP}`);
  const resolved = resolveCommand(agent.command);
  if (!resolved) throw new Error(`${agent.name} isn't installed or isn't on PATH`);
  return runSingle(resolved);
}

try {
  process.exit(await main(process.argv.slice(2)));
} catch (error) {
  console.error(`kittmux: ${error.message}`);
  process.exit(1);
}
