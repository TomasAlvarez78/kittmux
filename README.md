# kittmux

Runs AI coding sessions (Claude Code, Copilot CLI, Codex CLI, Gemini CLI) in one terminal.
Works on Windows, macOS and Linux with Node 24 or newer.

**Status:** early. One full-screen pane and the compatibility check work. Split panes, the status
sidebar and restore on launch are not built yet.

## Try it

```
npm install
node bin/kittmux.js doctor
node bin/kittmux.js doctor --keys
node bin/kittmux.js claude
```

If `doctor` says security software blocked node-pty, stop and ask IT. Don't work around it.

## What it does on your computer

- Runs only while its window is open. There is no background service or autostart.
- Opens no sockets or named pipes for other programs to connect to, and makes no network connections.
  The AI tools it starts make their own. On Windows, node-pty uses named pipes internally to exchange
  data with each terminal it opens.
- Starts your shell or the AI tool you choose, and ends it when kittmux closes.
- Native code: `node-pty` (MIT, published by Microsoft), which opens the terminals.
  Everything else is plain JavaScript.
