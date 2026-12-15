# kittmux

Runs several AI coding sessions (Claude Code, Copilot CLI, Codex CLI, Antigravity CLI) and shells side by
side in one terminal, and shows which ones need you. For Windows, macOS and Linux, with Node 24 or newer.

## Start

```
npm install
node bin/kittmux.js doctor     # check that it works on this computer
node bin/kittmux.js
```

To type just `kittmux` from any folder, run `npm link` here once.

| Command | What it does |
|---|---|
| `kittmux` | Reopens your saved sessions |
| `kittmux claude` | The same, plus a new session in this folder (`copilot`, `codex`, `agy` and `shell` work too; `gemini` also opens Antigravity) |
| `kittmux --fresh` | Starts empty. The previous layout is kept as `state.previous.json` |
| `kittmux doctor` | Checks Node, terminal support and your AI tools |
| `kittmux doctor --keys` | Shows what each key press sends |

## Keys

Press **Ctrl+B**, let go, then press:

| Key | Action |
|---|---|
| `c` | New session |
| `v` / `-` | New session to the right / below |
| `h j k l` or arrows | Move between panes |
| `1` to `9` | Go to a session |
| `o` | Go to the next session that needs you |
| `z` | Zoom the current pane |
| `r` | Resize with the arrows, then Esc |
| `e` | Scroll back with the arrows or PgUp, then Esc |
| `b` | Show or hide the sidebar |
| `x` | Close the current pane |
| `q` | Quit |
| `?` | Help |
| Ctrl+B again | Send Ctrl+B to the program |

To select text in one pane only, zoom it (`z`) and hide the sidebar (`b`) first.

## Status

`● working`, `▲ waiting for you` (also rings the bell), `○ idle`, and `✓ done`, which means it finished
while you were in another pane. kittmux works this out from what each tool shows on screen, so an update
to a tool can break it until the rules in `src/agents/rules` are updated. AI tools started by hand inside
a shell pane don't get a status.

## What happens when you quit

Closing kittmux stops everything in it. The next start reopens the same panes and folders:

- **Claude Code, Copilot:** each pane continues its own conversation. If you switched conversation inside
  the tool, for example with `/clear`, you may get the original one.
- **Codex, Antigravity:** continue the latest conversation in that folder. If two panes share a folder, Codex
  asks which one and Antigravity starts fresh; type `/resume` to choose.
- **Shells:** start again in the folder they were opened in.

## Security

- Runs only while its window is open. No background service, no autostart, no self-update.
- Makes no network connections and no SSH connections, and opens no sockets. The AI tools make their own
  connections.
- On Windows, `node-pty` uses named pipes internally to exchange data with each terminal it opens. They
  aren't meant for other programs.
- Saves only the layout, folders, tool names and conversation ids, never what was on screen:
  `%LOCALAPPDATA%\kittmux` on Windows, `~/.local/state/kittmux` elsewhere.
- Programs in a pane can copy to your clipboard, as they can in most terminals. They can't read it through kittmux.
- Dependencies: `node-pty` (Microsoft, MIT; includes native code that opens the terminals),
  `@xterm/headless` and `@xterm/addon-unicode11` (MIT, plain JavaScript). Versions are pinned.

If security software blocks kittmux, ask IT. Don't work around it.

## Development

`npm test` runs the tests. `scripts/port-rules.py` regenerates the status rules from herdr's.
See `NOTICE` for what is adapted from herdr.
