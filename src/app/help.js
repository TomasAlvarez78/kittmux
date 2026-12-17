/** What `kittmux --help` shows. It imports nothing, so it works even without the packages. */
export const HELP = `kittmux: run several AI coding sessions in one terminal

Usage:
  kittmux                 Reopen your saved sessions
  kittmux <tool>          The same, plus a new session in this folder
                          (claude, copilot, codex, agy or shell)
  kittmux --fresh         Start empty instead of reopening saved sessions
  kittmux doctor          Check that kittmux works on this computer
  kittmux doctor --keys   Show what each key press and click sends
  kittmux --version       Show the version

Inside kittmux, press Ctrl+B then ? for the keys.`;
