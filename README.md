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

To type just `kittmux` from any folder, run `npm link` here once. On Windows Terminal, do the
[setup below](#before-using-it-in-windows-terminal) first.

| Command | What it does |
|---|---|
| `kittmux` | Reopens your saved sessions |
| `kittmux claude` | The same, plus a new session in this folder (`copilot`, `codex`, `agy` and `shell` work too; `gemini` also opens Antigravity) |
| `kittmux --fresh` | Starts empty. The previous layout is kept as `state.previous.json` |
| `kittmux doctor` | Checks Node, terminal support and your AI tools |
| `kittmux doctor --keys` | Shows what each key press and click sends |

### Before using it in Windows Terminal

By default, Windows Terminal has a black background, a margin, and space for a scrollbar on the right, so kittmux
looks off-centre. To fix that, do this once:

1. Open Windows Terminal's settings and choose **Open JSON file**.
2. Add these lines inside `"profiles"` → `"defaults"`, with a comma between them and any lines already there:

   ```json
   "background": "#1E1E2E",
   "padding": "0",
   "scrollbarState": "hidden"
   ```
3. Save the file.

This applies to every tab, not just kittmux. The background is the one of the Catppuccin Mocha theme. For the others,
use `#1A1B26` (Tokyo Night), `#282828` (Gruvbox) or `#2E3440` (Nord).

## Keys

Press **Ctrl+B**, let go, then press one of these. Ctrl+B itself can be changed in the settings.

| Key | Action |
|---|---|
| `c` | New session |
| `v` / `-` | Split: new session to the right / below. You can still change it after picking the tool |
| `h j k l` or arrows | Move between panes |
| `1` to `9` | Go to a session |
| `o` | Go to the next session that needs you |
| `z` | Zoom the current pane |
| `r` | Resize with the arrows, then Esc |
| `e` | Scroll back with the arrows or PgUp, then Esc |
| `w` | Choose a workspace |
| `N` / `W` / `D` | New workspace / rename it / close it |
| `s` | Settings |
| `f` / `p` / `u` | Files, Plan or Usage in the side panel; the same key closes it |
| `b` | Show or hide the sidebar |
| `x` | Close the current pane |
| `q` | Quit |
| `?` | Help |
| Ctrl+B again | Send Ctrl+B to the program |

## Workspaces

Each workspace has its own name, folder, panes and layout. Use them to keep different pieces of work apart.
Hidden workspaces keep running, and the sidebar shows which ones need you; `o` goes there. When kittmux starts,
only the workspace you last used starts its sessions. The others start when you first open them.

## Finding the AI tools

kittmux looks for `claude`, `copilot`, `codex` and `agy` on PATH, and then in the folders their installers usually
use, such as `.local\bin` in your user folder. If one still isn't found, open Settings, choose it under **AI tools**,
and browse to its folder or paste its path. `doctor` says where each one was found.

## Waiting sessions

**Waiting**, at the bottom of the sidebar, lists the AI sessions of every workspace that aren't doing anything:
those waiting for you, then done, then idle, the longest wait first. Click one to go to it. The time counts from
when it stopped or asked, or from when kittmux started it. Workspaces you haven't opened yet aren't included.
Below it is a reminder of the main keys. Both can be switched off in the settings, and make way for workspaces
and sessions when the window is low.

## Choosing a folder

Type a path or browse: up and down highlight a folder, right goes into it, left goes up, Tab completes a name.
**Opens in** always shows the full path that Enter will use. Clicking a folder goes into it.

## Side panel

The panel follows the session you're in. Esc gives the keyboard back to the session; Ctrl+B then right goes to
the panel. While you're in it, Ctrl+B then `z` makes it wide. In a narrow window it covers the sessions, and Esc
hides it.

- **Files:** the session's folder, read-only. Markdown is formatted. `.` shows hidden files, and backspace goes
  back from a file to the list. Files over 1 MB and files that aren't text aren't shown.
- **Plan:** the plan written by the session's tool, updated as it changes. Works with Claude Code, Copilot and
  Antigravity. Antigravity doesn't say which conversation a session is in, so with two of them in one folder you
  see the plan of the one used last. After `/clear`, Claude and Copilot may still show the earlier plan.
- **Usage:** how much of each tool's limits is used (not what's left). Copilot only records credits used on this computer, not your
  remaining allowance. Codex isn't supported yet. Read when you open it, when you press `r`, and every 5 minutes
  while it's open.
  - **Daily activity:** one square per day, brighter on busier days, on a separate scale for each tool. Click one to
    see its amount. Claude and Antigravity count tokens: sent, stored in the cache and written, but not those read
    again from the cache. Copilot counts credits. It covers this computer only, from the logs the tools still have.
    kittmux keeps the daily totals, so they stay after the tools delete old logs. Antigravity's format isn't
    documented, so an update to it may stop its graph.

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
to set the clipboard (OSC 52), such as kitty, Ghostty or Windows Terminal. macOS's Terminal app doesn't.

## Settings

Click **⚙ Settings** or press Ctrl+B then `s`: mouse, sidebar, side panel, alerts, where the AI tools are, theme (Terminal, Catppuccin Mocha,
Tokyo Night, Gruvbox, Nord), accent colour and the command key. Themes colour kittmux's own parts, not the programs
inside it. Settings are kept in `settings.json`, in the folder listed under Security.

## Status

`● working`, `▲ waiting for you` (also makes a sound), `○ idle`, and `✓ done`, which means it finished
while you were in another pane. kittmux works this out from what each tool shows on screen, so an update
to a tool can break it until the rules in `src/agents/rules` are updated. AI tools started by hand inside
a shell pane don't get a status.

Sounds are in the settings. macOS plays its own Ping and Glass sounds, because many terminals mute the bell.
Windows and Linux use the terminal's bell, so it has to be on there.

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
- The **Usage** tab runs `claude --safe-mode -p /usage` and `agy usage`, which contact their own services. It can be
  switched off in the settings. On macOS, alerts run `afplay`. kittmux starts nothing else by itself.
- The side panel only reads. It looks in the session's folder, and for plans and usage in the folders where the
  tools keep their own files. For daily activity it goes through their conversation logs and keeps only
  dates and amounts. It never reads login details.
- On Windows, `node-pty` uses named pipes internally to exchange data with each terminal it opens. They
  aren't meant for other programs.
- Saves only settings (including any tool paths you set), workspace names, the layout, folders, tool names, conversation ids and how much each tool was
  used per day (`usage.json`), never what was on screen or in a conversation:
  `%LOCALAPPDATA%\kittmux` on Windows, `~/.local/state/kittmux` elsewhere.
- Programs in a pane can copy to your clipboard, as they can in most terminals. They can't read it through kittmux.
- Dependencies: `node-pty` (Microsoft, MIT; includes native code that opens the terminals),
  `@xterm/headless` and `@xterm/addon-unicode11` (MIT, plain JavaScript). Versions are pinned.

If security software blocks kittmux, ask IT. Don't work around it.

## Development

`npm test` runs the tests. `scripts/port-rules.py` regenerates the status rules from herdr's.
See `NOTICE` for what is adapted from herdr.

## License

Apache 2.0 (see `LICENSE`). Free to use, change and share. kittmux is inspired by
[herdr](https://github.com/herdrdev/herdr) and includes parts adapted from it; see `NOTICE`. It isn't affiliated
with herdr.
