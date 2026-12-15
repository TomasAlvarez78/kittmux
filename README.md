# kittmux

Runs several AI coding sessions (Claude Code, Copilot CLI, Codex CLI, Antigravity CLI) and shells side by
side in one terminal, grouped into workspaces, and shows which ones need you. For Windows, macOS and Linux,
with Node 24 or newer (24.2 or newer on Windows, for the mouse).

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
| `kittmux doctor --keys` | Shows what each key press and click sends |

## Keys

Press **Ctrl+B**, let go, then press one of these. Ctrl+B itself can be changed in the settings.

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
| `w` | Choose a workspace |
| `N` / `W` / `D` | New workspace / rename it / close it |
| `s` | Settings |
| `b` | Show or hide the sidebar |
| `x` | Close the current pane |
| `q` | Quit |
| `?` | Help |
| Ctrl+B again | Send Ctrl+B to the program |

## Workspaces

Each workspace has its own name, folder, panes and layout. Use them to keep different pieces of work apart.
Hidden workspaces keep running, and the sidebar shows which ones need you; `o` goes there. When kittmux starts,
only the workspace you last used starts its sessions. The others start when you first open them.

## Mouse

| Action | What it does |
|---|---|
| Click | Focuses a pane, or opens whatever you click: a session, workspace, button or setting |
| Wheel | Scrolls the pane under the pointer |
| Drag a divider, or the title row between stacked panes | Resizes |
| Drag inside a pane | Selects that pane's text and copies it |
| Double-click | Copies a word |
| Alt (Option) + drag | Selects text in a program that uses the mouse itself, such as Copilot |

Shift+drag uses your terminal's own selection, if it supports that. Copying needs a terminal that allows programs
to set the clipboard (OSC 52), such as Ghostty or Windows Terminal. macOS's Terminal app doesn't.

## Settings

Click **⚙ Settings** or press Ctrl+B then `s`: mouse, sidebar, alerts, theme (Terminal, Catppuccin Mocha,
Tokyo Night, Gruvbox, Nord), accent colour and the command key. Themes colour kittmux's own parts, not the programs
inside it. Settings are kept in `settings.json`, in the folder listed under Security.

## Status

`● working`, `▲ waiting for you` (also rings the bell), `○ idle`, and `✓ done`, which means it finished
while you were in another pane. kittmux works this out from what each tool shows on screen, so an update
to a tool can break it until the rules in `src/agents/rules` are updated. AI tools started by hand inside
a shell pane don't get a status.

## What happens when you quit

Closing kittmux stops everything in it. The next start reopens the same workspaces, panes and folders:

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
- Saves only settings, workspace names, the layout, folders, tool names and conversation ids, never what was on screen:
  `%LOCALAPPDATA%\kittmux` on Windows, `~/.local/state/kittmux` elsewhere.
- Programs in a pane can copy to your clipboard, as they can in most terminals. They can't read it through kittmux.
- Dependencies: `node-pty` (Microsoft, MIT; includes native code that opens the terminals),
  `@xterm/headless` and `@xterm/addon-unicode11` (MIT, plain JavaScript). Versions are pinned.

If security software blocks kittmux, ask IT. Don't work around it.

## Development

`npm test` runs the tests. `scripts/port-rules.py` regenerates the status rules from herdr's.
See `NOTICE` for what is adapted from herdr.
