# Design

## Context

- **Colours.** The Fancy colours come from `fancy()` in `src/ui/theme.js`: `sections` for the sidebar, `tools` and
  `files`. They are built from each theme's accents, or from the terminal's 16 colours for the Terminal theme.
  `createTheme(name, accent)` is called from `Renderer.setTheme()`, and `Commands.#settingChanged` calls that only
  for `theme` and `accent`.
- **Panes.** A pane is a rectangle from `layout.place()`: its first row is the title, and the rest is the session.
  Panes side by side have a `│` divider column between them. Panes stacked use their title rows as the line between.
  The session's size comes from `Placement.inner()`, used to start and resize each PTY. `Renderer.#drawPane` computes
  the same area again from the rectangle, for drawing and for the click area that `Pointer` uses.
- **Panel tabs.** `Panel.draw()` writes each tab name in `dim`, and the open one in `strongAccent;4`. In Fancy,
  `#drawBoxes` draws the panel's box in `accent` when the panel is focused and in `border` when it isn't, and the line
  under the open tab in `strongAccent`.
- **Settings.** The Settings dialog lists every entry of `SETTINGS`, grouped by section. Tool paths open another
  dialog and come back with `openSettings(key)`.
- **Plain.** Plain is pinned by `test/ui/plain.snapshot.json`.

## Goals / Non-Goals

**Goals:**
- One place decides a session's size, so drawing, clicks and the PTY always agree.
- `auto` gives exactly today's colours, so nothing changes for a user who never opens the submenu.

**Non-Goals:**
- No new dialog class: the submenu is the Settings dialog showing only one section.
- No change to `layout.js`: the rectangles, dividers and handles stay as they are.

## Decisions

- **The session's area comes from one function.** `Placement` gets `inside(rect)`:
  - In Plain it returns `{ x, y: y + 1, w, h: h - 1 }`, as today.
  - In Fancy it returns `{ x: x + 1, y: y + 1, w: w - 2, h: h - 2 }`.

  `inside()` sets no lower limit, so `#drawPane` can stop drawing when a tiny pane has no room inside
  (`w < 1 || h < 1`) instead of drawing over its border. `inner(ws, id)` uses `inside()` and keeps today's lower
  limits for the PTY only. `#drawPane` uses `inside()` instead of computing its own area. Alternative: shrink the rectangles
  in `layout.place()`. Rejected, because the dividers, the resize handles and the keys that move between panes all
  read those rectangles.
- **Every pane gets a box, not only the focused one.** With a box only on the focused pane, its size would change at
  every focus move, and the program inside would redraw. The cost is 2 columns and 1 row per pane, only in Fancy.
- **The box.**
  - The title row becomes `╭─ 1 name · topic ⏺ status ─ cwd ─╮`: the same text as today, between corners.
  - The sides are `│` and the last row is `╰──╯`.
  - The box is drawn in `border`. The focused pane's box, while the panel doesn't have the keyboard, is drawn in the
    selected colour.
  - The pane name keeps its tool's colour.
  - The thicker `━` line goes: the box colour now shows the focus.
- **No dividers in Fancy.** The divider column stays empty, so two boxes have a gap between them, like the sidebar's
  boxes. It still has its resize handle, so dragging works as before.
- **The selected colour.** `auto` means today's rule: the tool's colour, or the accent for a shell. A chosen accent is
  used for every pane. The theme gets `selected`, an empty string for `auto` or a style, and `#drawPane` falls back
  to the tool rule when it is empty. It is a string, not `null`, so every theme keeps the same shape: `barOf()` keeps
  only string styles, and the theme test reads every style as a string.
- **Style changes resize.** `#settingChanged` adds `style` to the keys that call `workspaces.arrange()`. Each session
  then gets the size of its new inside, the same way a sidebar width change does today.
- **Tab colours.**
  - `fancy()` gains `tabs: { files: orange, plan: purple, prompts: green, agents: blue, usage: teal }`.
  - In Fancy, each tab name is drawn in its colour, and the open one in `bold(colour);4`. The `━` under it, and while
    focused the panel's box and its `│` edge, take the open tab's colour.
  - In Plain the tab names are drawn as today.
- **Colour settings.** There are ten `choice` settings in a new section, `Fancy colours`:
  - for the sidebar: `colourWorkspaces`, `colourSessions`, `colourHistory`, `colourKeys`;
  - for the tabs: `colourFiles`, `colourPlan`, `colourPrompts`, `colourAgents`, `colourUsage`;
  - for the pane: `colourSelected`.

  Each one accepts `auto` (labelled "From the style"), `blue`, `purple`, `green`, `orange`, `pink` or `teal`. Pink is
  offered even though it equals purple in some themes: the user picks what they see.
- **Passing the choices to the theme.** `createTheme(name, accent, colours = {})` takes a map from part to accent
  name. `fancy()` uses a chosen accent in place of its default when the value isn't `auto`.
  `Settings.fancyColours()` builds the map. `Renderer.setTheme()` passes it on, and `#settingChanged` calls
  `setTheme()` for any key of the section.
- **The submenu.**
  - `SettingsDialog` takes an optional `section` and lists only that section's settings when it gets one.
  - Without it, the dialog leaves that section out and adds a row "Fancy colours ›" under Style, which calls
    `onColours`.
  - `Commands` opens the same dialog with `section: 'Fancy colours'`. Esc on it calls `onBack`, which goes back to
    Settings on the "Fancy colours ›" row, as `#askToolPath` does today. That row has no key in `SETTINGS`, so the
    dialog finds it by its own mark and never reads `SETTINGS` for it.
  - The submenu's box is titled "Fancy colours", has no "See all keys" row, and starts on its first setting, because
    it has no heading row.
  - Alternative: a new dialog class. Rejected, because it would repeat the rows, the moving and the clicks of
    `SettingsDialog`.

## Risks / Trade-offs

- [Each pane is 2 columns narrower and 1 row shorter in Fancy] → Plain keeps every cell. The README says so.
- [A click on a box's border] → `#drawPane` registers the pane's click area on the whole rectangle below the title
  row, with the session's area inside it, as today in Plain. `Pointer` already keeps a click inside the session's
  area, so a click on the border focuses the pane and reaches the nearest edge cell.
- [A chosen colour may be close to the border or the background in one theme] → Every option is a theme accent, and
  the contrast test is extended to the tab colours and to every accent a part can take, pink included.
- [`src/app/` changes while another piece of work also plans to change it] → The changes are a few lines in three
  files, and this change is merged first.
- [The Plain snapshot changes by mistake] → `test/ui/plain.test.js` fails on any change, and the snapshot is not
  rewritten.
