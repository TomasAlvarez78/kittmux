# Proposal

## Why

In the Fancy style, the sidebar has a colour for each part, but the side panel's tabs are all dim, and the focused
session only stands out by a thicker top line. It's hard to see at a glance which tab is open and which session has
the keyboard. The colours are also fixed: the user can pick a theme and an accent, but not which colour each part takes.

## What Changes

- In the Fancy style, each side panel tab (Files, Plan, Prompts, Agents, Usage) has a colour of its own. The open tab
  is bold and underlined in its colour. When the panel has the keyboard, its box takes the open tab's colour.
- In the Fancy style, every pane is drawn in a box: grey for the others, and in the selected colour for the focused
  one. All panes get a box, not only the focused one, so a session keeps its size when the focus moves. If it didn't,
  the program inside would redraw on every change of focus. Each pane gives 2 columns and 1 row to its box. Between
  boxes there is a free column instead of the `│` divider, and it still resizes when dragged.
- Changing the style between Plain and Fancy resizes the sessions to fit.
- Settings get a "Fancy colours ›" row under Style. It opens a submenu with one colour for each part:
  - the sidebar's Workspaces, Sessions, History and Keys;
  - the five panel tabs;
  - the selected pane.

  Each one can be "From the style" (today's colour, the default) or one of the theme's accents: blue, purple, green,
  orange, pink or teal. Esc goes back to Settings.
- Waiting and Done keep their colours, because those colours mean something. The Plain style does not change at all.

Out of scope:

- Any change to the Plain style.
- Colours given as hex values, or colours outside the theme's accents.
- Choosing the colours of Waiting, Done, each AI tool, or the file type tags.
- Several named colour sets to choose from.

This touches nothing in "What it must never do" of AGENTS.md: no network, no new dependency, no program started, and
nothing read or saved beyond the settings file kittmux already writes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `settings-and-styles`:
  - the Fancy style requirement drops "a thicker line on the focused pane", and "nothing a click finds moves" now
    applies to the side panel and the last row, while a click inside a session still reaches the same cell of its
    terminal;
  - a new requirement for the pane boxes;
  - a new requirement for the Fancy colours submenu.
- `side-panel`: a new requirement for the tab colours in the Fancy style.

## Impact

- `src/ui/theme.js`: colours for the tabs and the selected pane, and the colours chosen in the submenu.
- `src/ui/panel/index.js`: tab names and the panel's box in the tabs' colours.
- `src/system/settings.js`: ten new choice settings in a "Fancy colours" section.
- `src/ui/dialogs/settings.js`: the "Fancy colours ›" row, and the same dialog showing only that section.
- `src/app/placement.js`, `src/app/renderer.js`, `src/app/commands.js`: the pane box, the session size in Fancy,
  opening the submenu, and applying the colours. These are small changes.
- Tests in `test/ui/fancy.test.js`, `test/ui/panel.test.js`, `test/ui/dialogs.test.js`,
  `test/system/settings.test.js` and `test/app/settings.test.js`. The Plain snapshot `test/ui/plain.snapshot.json`
  must stay the same.
- README.md: the Fancy style and Settings.
