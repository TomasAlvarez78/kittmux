---
name: extend-kittmux
description: Steps to add an AI tool, a side panel tab, a dialog, a setting or a key to kittmux, with every file and test that has to change. Use it whenever one of those is added or changed.
---

# Extending kittmux

Read `AGENTS.md` first: it has the folders, what kittmux must never do, and how a change goes through OpenSpec. Then
follow the part for what you're adding, and finish with **Before you're done**.

## An AI tool

1. Make `src/agents/<tool>/index.js`, which exports the tool's entry. `src/agents/codex/index.js` is the smallest one and
   `src/agents/claude/index.js` the most complete. The comment in `src/agents/index.js` explains every field. These are
   needed: `id`, `name`, `short`, `command`, `rules`, `newline`, `start`, `resume`, `help` and `expects`. `usage` needs
   `daily` and `unit` too. Leave out what else the tool can't do, and kittmux will say it isn't available.
2. Make `src/agents/<tool>/rules.js`, which tells its status from its screen. If herdr has rules for it, add it to
   `FILES` in `scripts/port-rules.py`, generate them, and update `NOTICE`. If not, write them by hand in the same format;
   `src/terminal/detect.js` explains it. The states are `working`, `blocked` (waiting for the user) and `idle`.
3. Add what it supports, one file each, as the other tools do: `history.js`, `plans.js`, `talk.js`, `usage.js`. Look in
   `src/agents/shared/` first. Never import from another tool's folder: if two need something, move it to `shared/`.
4. Add it to `agents` in `src/agents/index.js`.
5. Add its path to `SETTINGS` in `src/system/settings.js`, with `file('<command>')`. If its installer uses a folder of its
   own, add it to `usualFolders` in `src/system/tools.js`.
6. Add it to the list in `src/app/help.js`.
7. Tests: its statuses in `test/terminal/detect.test.js`, and what it supports in `test/agents/`. Add the
   new tool after the others: some tests in `test/app/` pick one by its number.
8. README: the first paragraph, the commands, "Finding the AI tools", "What happens when you quit", and the parts about
   what each tool supports.

Use only real output of the tool for the rules and the readers. Starting it may spend credits or ask to trust a folder,
so ask the user first.

## A side panel tab

1. Make `src/ui/panel/<tab>.js` with a class. `plan.js` is a good example. The panel uses:
   - `refresh()`: reads what it shows and returns whether it changed. It runs every second while the tab is on screen, so
     compare before reading a file again.
   - `draw(grid, t, { x, y, w, h }, focused)`, `key(name)`, `wheel(lines)` and the `hint` for the last row.
   - If it shows a document, `document`: its `Viewer`, or null. Scrolling, selecting and copying then work by themselves.
2. In `src/ui/panel/index.js`, add it to `TABS` and to `view`. If it can be clicked, register areas with
   `type: 'panel'` and handle them in `mouse()`.
3. Give it a key: add it to `PANEL_KEYS` in `src/app/commands.js` and follow **A key** below.
4. Tests: `test/ui/panel.test.js`, and one in `test/app/side-panel.test.js` if it depends on the session.

What it reads from a tool belongs in `src/agents/`, not in the tab.

## A dialog

1. Make `src/ui/dialogs/<dialog>.js` with a class. `confirm.js` is the smallest one. It needs:
   - `input(token)` and `click(value)`, which return true to close it.
   - `draw(grid, t)`, which starts with `box()`. What can be clicked is an area `{ type: 'dialog', value }`.
   - What was chosen goes to a function given to it, such as `onDone`. A dialog never changes sessions or settings itself.
2. Export it from `src/ui/dialogs/index.js`.
3. Open it in `src/app/commands.js` with `this.view.dialog = new …`, and do there what was chosen.
4. Use `TextField`, `Line` and `FolderField` for text, so the editing keys work.
5. Tests: `test/ui/dialogs.test.js`. Try it also in a small window.

## A setting

1. Add it to `SETTINGS` in `src/system/settings.js`, with its section, label and type. The Settings window and saving it
   need nothing else. The default must keep kittmux working as before.
2. Read it with `settings.get('<key>')` when it's needed, and don't keep a copy.
3. If something has to happen at once when it changes, add it to `#settingChanged` in `src/app/commands.js`.
4. Tests: `test/system/settings.test.js`, and `test/app/settings.test.js` if it has an effect at once.
5. README: "Settings", or the part about what it changes.

## A key

1. Check that it's free in `run` of `src/app/commands.js`, and add it there. Keys that need a session go after
   `if (!pane) return`.
2. Add it to `KEYS` (help) and `MENU` (the box after Ctrl+B) in `src/ui/dialogs/keys.js`.
3. If it should also be clickable, register an area where it's drawn, and handle it in `src/app/pointer.js`.
4. README: the table in "Keys".
5. Tests: `test/app/keys.test.js`.

Never take a key that doesn't follow Ctrl+B: those belong to the program in the pane.

## Before you're done

- `npm test` passes, also `test/architecture.test.js`.
- The change's spec in `openspec/changes/<name>/specs/` says what is new, and names the new tests under "Tested by:".
- If it starts a program, reads a new place or saves something new, the README's "Security" says so.
- Nothing in it is slow: the screen is drawn many times per second, so drawing never reads files.
- For something big, offer the user a review by the `architecture-reviewer` agent.
