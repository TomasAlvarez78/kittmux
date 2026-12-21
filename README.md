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
| `kittmux --version` | Shows the version |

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

Press **Ctrl+B**, let go, then press one of these. A box shows them, the most useful first, and you can click them
too. Ctrl+B itself can be changed in the settings.

| Key | Action |
|---|---|
| `c` | New session |
| `H` | History: resume an earlier conversation |
| `n` | Name this session |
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
| `m` | My prompts in this session, with their answers |
| `a` | The subagents this Claude session started |
| `t` | Show or hide the to-do under them |
| `b` | Show or hide the sidebar |
| `x` | Close the current pane |
| `q` | Quit |
| `U` | Restart to use a new version |
| `?` | Help |
| Ctrl+B again | Send Ctrl+B to the program |

**Ctrl+Enter** or **Shift+Enter**, without Ctrl+B, adds a line to a message instead of sending it. It needs a terminal
that can tell them from Enter, such as kitty, Ghostty or Windows Terminal 1.25. Elsewhere, try Ctrl+J. Checked with
Claude Code, Copilot and Antigravity. In a shell they work as Enter.

### While writing

These work in the to-do, kittmux's text boxes, the message of an AI tool and shells. Programs that fill the screen of a
shell, such as vim, get the keys as they are.

| Keys | What they do |
|---|---|
| Option, Alt or Ctrl + left/right | Move by word |
| Option, Alt or Ctrl + Backspace/Delete | Delete a word |
| Cmd + left/right, or Home/End | Go to the start or end of the line |
| Cmd + Backspace | Delete to the start of the line |
| Cmd or Ctrl + up/down | Go to the start or end (to-do only) |
| Shift + any of the arrows above | Select, to delete, replace or copy with Ctrl+C (to-do only) |

Cmd only works in terminals that pass it on, such as kitty. macOS uses Ctrl with the arrows to switch desktops, unless
you change that in its keyboard settings.

## Session names

Each AI session shows what it's about, without asking any AI. Claude Code and Copilot give their conversations a title,
and kittmux uses it. Until there's one, and for Antigravity, it picks the most telling words of your first three prompts,
in English or Spanish, so some names will be odd. Ctrl+B then `n` gives a session your own name; an empty one brings
the automatic name back. Codex, shells, and Antigravity sessions that share a folder have no automatic name. It can be
switched off in the settings.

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

## History

**↺ History** lists the 50 latest conversations each of Claude Code, Copilot and Antigravity on this computer, the
newest first. Type to search, or press Tab for this folder only. Enter resumes one in its own folder, or goes to it if
it's already open in kittmux. One that's open in another window has to be closed there first. Codex isn't supported yet.

## Choosing a folder

Type a path or browse: up and down highlight a folder, right goes into it, left goes up, Tab completes a name.
**Opens in** always shows the full path that Enter will use. Clicking a folder goes into it.

## Side panel

The panel follows the session you're in. Esc gives the keyboard back to the session; Ctrl+B then right goes to
the panel. While you're in it, Ctrl+B then `z` makes it wide. In a narrow window it covers the sessions, and Esc
hides it.

- **Files:** the session's folder, read-only. Markdown is formatted. `.` shows hidden files, and backspace goes
  back from a file to the list. Files over 1 MB and files that aren't text aren't shown. In the
  [Fancy style](#fancy-style), a coloured tag before each file says its kind: `js`, `ts`, `{}` (JSON), `md`, `py`,
  `ym` (YAML), `sh`, `<>` (HTML), `cs` (CSS), `im` (images), and `··` for anything else.
- **Plan:** the plan written by the session's tool, updated as it changes. Works with Claude Code, Copilot and
  Antigravity. Antigravity doesn't say which conversation a session is in, so with two of them in one folder you
  see the plan of the one used last, unless you opened them from the history. Claude's and
  Copilot's plans also follow `/resume` and `/clear`. For Copilot this comes from its log, which a Copilot update could
  change; then you'd see the earlier plan.
- **Prompts:** what you asked in this session's conversation, the newest first. Open one to read it with its answer; left
  and right go to older and newer ones. The session itself doesn't move. Works with Claude Code and Copilot. For
  Antigravity it shows only your prompts, with the same limit as the plan when two share a folder.
- **Agents:** the subagents the session started, those running first, then the newest. For each: its type, what it was
  asked to do, whether it's running or done, and when it last did something. One that hasn't finished and has done
  nothing for 10 minutes shows as stopped. Only to look at: kittmux never tells them anything. Works with Claude Code.
- **Usage:** how much of each tool's limits is used (not what's left). Copilot only records credits used on this computer, not your
  remaining allowance. Codex isn't supported yet. Read when you open it, when you press `r`, and every 5 minutes
  while it's open.
  - **Daily activity:** one square per day, brighter on busier days, on a separate scale for each tool. Click one to
    see its amount. Claude and Antigravity count tokens: sent, stored in the cache and written, but not those read
    again from the cache. Copilot counts credits. It covers this computer only, from the logs the tools still have.
    kittmux keeps the daily totals, so they stay after the tools delete old logs. Antigravity's format isn't
    documented, so an update to it may stop its graph.

### To-do

Under those tabs is a to-do for the session's folder, kept in its `TODO.md` (or the one it already has, such as
`todo.md`). The file is created once you write something, and it saves itself a second after you stop typing.

- Click it to write, or press Ctrl+B then down from the tab above. Tab goes back up, and Esc goes to the session.
- Type `[]` and a space for a task, and click its box to tick it. Enter adds another. Ctrl+Z undoes and Ctrl+Y redoes.
- Drag its line to change its height. `×` or Ctrl+B then `t` hides it.
- If something else changes the file, you see the new version. If you were typing at that moment, kittmux asks which
  one to keep. If your text can't be saved when you quit, it goes to a file in the folder listed under Security.
- Files over 200 KB, or that aren't UTF-8 text, can't be edited here.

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
Tokyo Night, Gruvbox, Nord), accent colour, style (Plain, or Fancy with boxes, and its colours) and the command key. Themes colour kittmux's own parts, not the programs
inside it. Settings are kept in `settings.json`, in the folder listed under Security.
The bottom edge of the window shows the version that's running.

### Themes

Choose them in Settings, under **Colours**, or edit `settings.json` while kittmux is closed:

```json
{ "theme": "catppuccin-mocha", "accent": "purple" }
```

| Setting | Values |
|---|---|
| `theme` | `terminal` (your terminal's own colours), `catppuccin-mocha`, `tokyo-night`, `gruvbox`, `nord` |
| `accent` | `theme` (the one that goes with it), `blue`, `purple`, `green`, `orange`, `pink`, `teal` |
| `style` | `plain`, or `fancy` for boxes and colours |
| `colourWorkspaces`, `colourSessions`, `colourHistory`, `colourKeys`, `colourFiles`, `colourPlan`, `colourPrompts`, `colourAgents`, `colourUsage`, `colourSelected` | `auto` (the Fancy style's own), `blue`, `purple`, `green`, `orange`, `pink`, `teal` |

Keep any other lines the file has. A value that isn't in the table is ignored. The space around kittmux is your
terminal's, so give it the same background: for Windows Terminal, see
[above](#before-using-it-in-windows-terminal). Colours of your own aren't supported.

### Fancy style

**Style: Fancy** puts each part of the sidebar in a box of its own colour, and separates the sessions waiting for you
from those that are done:

```
╭─ WORKSPACES ─────────╮
│▎App        1 waiting │
│ Backend       1 done │
│ + New workspace      │
╰──────────────────────╯
╭─ SESSIONS ───────────╮
│▎1  ● Fix the parser  │
│▎     working Claude …│
│ 2  ▲ Copilot CLI     │
│      waiting for you │
│ + New session        │
╰──────────────────────╯
╭─ HISTORY ────────────╮
│ ↺ Earlier sessions   │
╰──────────────────────╯
╭─ WAITING 1 ──────────╮
│ ▲ Copilot CLI     5m │
│   waiting · App      │
╰──────────────────────╯
╭─ DONE 1 ─────────────╮
│ ✓ Antigravity    12m │
│   done · Backend     │
╰──────────────────────╯
```

Each pane is in a box too: grey, and the one you're in takes the colour of its AI tool, or the accent for a shell.
The box takes a column on each side and a row at the bottom, so a session is a little smaller than in the Plain
style. Every pane has one, so a session keeps its size when you move between them. Each pane's title takes the
colour of its AI tool.

The side panel and the to-do get boxes, each tab of the panel has its colour, and the panel's box takes the open
tab's while you're in it. Each file in the Files tab gets a tag for its kind, and the last row counts the sessions
waiting, done and working. Where there isn't room for the sidebar's boxes, it's drawn as in the Plain style.

**Fancy colours ›**, under Style in Settings, chooses the colour of each sidebar part (Workspaces, Sessions,
History, Keys), each panel tab and the box of the pane you're in, from the theme's accents. Each starts as **From the
style**, the colour above. Waiting and Done keep theirs: red needs you, green has finished. Esc goes back to
Settings.

### Kitty mode

Also under **Colours**, and off by default. Adds meows, and cats where there's room to spare. They stay out of your
sessions, your files and anything you copy.

```
 /\_/\
( o.o )
 > ^ <
```

## Updating

kittmux never updates itself. After a `git pull`, or any change to its code, the last row offers to restart. Click it or
press Ctrl+B then `U`. kittmux first checks that the new code loads, and asks if something would be stopped. Then your
sessions open again as they do after quitting. If the new version needs other packages, it asks you to run `npm ci`.

## Status

`● working`, `▲ waiting for you` (also makes a sound), `○ idle`, and `✓ done`, which means it finished
while you were in another pane. kittmux works this out from what each tool shows on screen, so an update
to a tool can break it until the tool's `rules.js` in `src/agents` is updated. AI tools started by hand inside
a shell pane don't get a status.

Claude Code and Copilot sessions also show how much of their context window is used, such as `■■■□□ 62%`: one
square for each fifth, green below 50%, yellow up to 80% and red above. It comes from the tool's own log and goes down
after `/clear` or a compaction, with the next answer. Claude's log doesn't say how big the window is, so it counts as
200k tokens until the conversation passes that, and as 1M after. Antigravity and Codex don't record it, so they show
nothing. In a narrow pane it makes room for the status.

kittmux also shows a desktop notification when a session needs you or finishes, if you're in another window or can't see
that session. It says only the tool, the workspace and what happened. The terminal shows it, so it needs one that can:
kitty, Ghostty, WezTerm, iTerm2 or Windows Terminal 1.26. Others use the bell.

Sounds and notifications are in the settings. macOS plays its own Ping and Glass sounds, because many terminals mute the bell.
Windows and Linux use the terminal's bell, so it has to be on there.

## What happens when you quit

Closing kittmux stops everything in it. The next start reopens the same workspaces, panes and folders:

- **Claude Code, Copilot:** each pane continues the conversation it was in, also after `/resume` or `/clear`.
- **Anything opened from the history:** continues that same conversation.
- **Codex, Antigravity:** continue the latest conversation in that folder. If two panes share a folder, Codex
  asks which one and Antigravity starts fresh; type `/resume` to choose.
- **Shells:** start again in the folder they were opened in.

## Security

- Runs only while its window is open. No background service, no autostart, no self-update.
- Makes no network connections and no SSH connections, and opens no sockets. The AI tools make their own
  connections.
- The **Usage** tab runs `claude --safe-mode -p /usage` and `agy usage`, which contact their own services. It can be
  switched off in the settings. On macOS, alerts run `afplay`. kittmux starts nothing else by itself.
- The side panel only writes the to-do, `TODO.md` in the session's folder, and only after you type in it. For the rest it
  only reads: it looks in the session's folder, and for plans and usage in the folders where the
  tools keep their own files. For daily activity it goes through their conversation logs and keeps only
  dates and amounts. The history, session names and Prompts tab read titles,
  prompts and answers from the same logs, only to show them. To know which
  conversation Claude is in, kittmux reads the small file Claude keeps for each running session. For the Agents tab, it
  reads the small note Claude keeps on each subagent, and when its conversation last changed, never the conversation
  itself. It never reads login
  details.
- On Windows, `node-pty` uses named pipes internally to exchange data with each terminal it opens. They
  aren't meant for other programs.
- Saves only settings (including any tool paths you set), workspace names, the session names you type (not the automatic
  ones), the layout, folders, tool names, conversation ids and how much each tool was
  used per day (`usage.json`), never what was on screen or in a conversation:
  `%LOCALAPPDATA%\kittmux` on Windows, `~/.local/state/kittmux` elsewhere.
- Programs in a pane can copy to your clipboard, as they can in most terminals. They can't read it through kittmux.
- Dependencies: `node-pty` (Microsoft, MIT; includes native code that opens the terminals),
  `@xterm/headless` and `@xterm/addon-unicode11` (MIT, plain JavaScript). Versions are pinned.

If security software blocks kittmux, ask IT. Don't work around it.

## Development

The code is in folders by what it's responsible for, and each one may only use some of the others:

| Folder | What it has |
|---|---|
| `src/app` | Runs the window: workspaces, sessions, mouse, commands and saving |
| `src/ui` | What's on screen: side panel, dialogs, to-do, sidebar and themes |
| `src/agents` | One folder per AI tool |
| `src/terminal` | Runs programs, and reads keys and the mouse |
| `src/system` | Files, settings, finding programs and alerts |

What kittmux does is described in `openspec/specs/`, and each change is planned in `openspec/changes/` with
[OpenSpec](https://github.com/Fission-AI/OpenSpec). Its command is only needed to work on kittmux, not to run it.

`npm test` runs the tests, and one of them checks those rules. [AGENTS.md](AGENTS.md) explains them, for people and for AI
tools, and has [steps for adding](.claude/skills/extend-kittmux/SKILL.md) an AI tool, a tab, a dialog, a setting or a key.
`scripts/port-rules.py` regenerates the status rules from herdr's. See `NOTICE` for what is adapted from herdr.

## License

Apache 2.0 (see `LICENSE`). Free to use, change and share. kittmux is inspired by
[herdr](https://github.com/herdrdev/herdr) and includes parts adapted from it; see `NOTICE`. It isn't affiliated
with herdr.
