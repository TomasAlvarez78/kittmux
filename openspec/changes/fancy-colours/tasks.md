# Tasks

## 1. Tab colours in the side panel

- [x] 1.1 Tab colours.
  - Code:
    - in `src/ui/theme.js`, add `tabs` to `fancy()`: Files orange, Plan purple, Prompts green, Agents blue, Usage teal;
    - in `src/ui/panel/index.js`, in Fancy, draw each tab name in its colour and the open one in bold and underlined;
      draw the `━` under it, and while focused the panel's box and its `│` edge, in the open tab's colour.
  - Tests:
    - add "in the Fancy style, each tab has its colour, and the focused panel takes the open one's" to
      `test/ui/panel.test.js`: every tab's colour, the open tab bold and underlined, the box in the open tab's colour
      when focused and in the border colour when not, in the "terminal" theme and in "nord";
    - extend "the Fancy colours stand out from the background, in every area of every theme" in
      `test/system/settings.test.js` to the tab colours.
  - Verify: the new test fails before the code and passes after; `node --test test/ui/plain.test.js` passes without
    rewriting the snapshot; `npm test` passes.
  - Commit `feat(panel): give each tab its colour in the Fancy style`.

## 2. A box around every pane

- [x] 2.1 Pane boxes.
  - Code:
    - in `src/app/placement.js`, add `inside(rect)`: the Plain area as today, and in Fancy one column in from each
      side and one row up from the bottom, with no lower limit; make `inner()` use it and keep its lower limits for
      the PTY;
    - in `src/app/renderer.js`:
      - make `#drawPane` use `inside()`, and stop when the inside has no room (`w < 1 || h < 1`);
      - register the pane's click area on the whole rectangle below the title row, with the inside as `inner`, so a
        click on the border focuses the pane;
      - draw the box: the title row between `╭` and `╮`, the sides and `╰──╯`;
      - draw it in `border`, and the focused pane's box in the selected colour while the panel doesn't have the
        keyboard; for now that colour is the tool's colour, or the accent for a shell;
      - drop the `━` line, and draw no dividers in Fancy;
    - in `src/app/commands.js`, make a change of `style` call `workspaces.arrange()`.
  - Tests in `test/ui/fancy.test.js`:
    - rename the first test to "in the Fancy style, pane titles take their tool's colour, and the last row counts the
      sessions", and change what it checks to match;
    - add "in the Fancy style every pane is in a box, the focused one in the selected colour": two panes side by side
      and two stacked, the box characters, the colours, and the boxes back to grey when the panel has the keyboard;
    - add "moving the focus doesn't resize a session in the Fancy style";
    - add to the box test: a click on a side or the bottom border focuses that pane, and a tiny pane draws nothing
      outside its rectangle;
    - in "the Fancy side panel is a box, with the to-do in another, and clicks land where they did", compare only the
      side panel's columns, since the panes now move on purpose;
    - change "the Fancy style doesn't move what a click finds in the panes or the last row" to "the Fancy style
      doesn't move what a click finds in the side panel or the last row, and a click in a session reaches the same
      cell".
  - Test in `test/app/settings.test.js`: add "changing the style resizes the sessions", with a stand-in session that
    reports its size.
  - Verify: the new tests fail before the code and pass after; the Plain snapshot is unchanged; `npm test` passes.
  - Commit `feat(fancy): draw every pane in a box, the focused one in colour`.

## 3. The Fancy colours submenu

- [x] 3.1 Colour settings and the submenu.
  - Code:
    - in `src/system/settings.js`:
      - add the ten `colour…` settings in a "Fancy colours" section, each a choice of `auto` ("From the style") and
        the six accents;
      - add `fancyColours()`, which returns the chosen colours by part;
    - in `src/ui/theme.js`, make `createTheme(name, accent, colours)` use a chosen accent in place of the default for
      each part, and set `selected` to `''` when it is `auto`; make `#drawPane` use `selected` when it isn't empty;
    - in `src/app/renderer.js`, make `setTheme()` pass the colours;
    - in `src/ui/dialogs/settings.js`, add `section` and `onColours` / `onBack`: the main dialog leaves the section
      out and shows "Fancy colours ›" under Style; the submenu shows only that section, is titled "Fancy colours",
      has no "See all keys" row and starts on its first setting;
    - in `src/app/commands.js`, open the submenu, go back to Settings on Esc, and call `setTheme()` for any key of
      the section.
  - Tests:
    - in `test/system/settings.test.js`, add "the Fancy colours start from the style's own, and accept only the
      theme's accents": `auto` gives exactly today's styles, and an invalid value falls back to `auto`; also check
      "every theme and accent defines the same styles" with `auto` and with chosen colours, and extend the contrast
      test to every accent a part can take, pink included;
    - in `test/ui/dialogs.test.js`, add "Settings open the Fancy colours in a submenu of their own": the row, the
      filtered list without Waiting and Done, Esc going back on that row, and the submenu readable in a narrow window;
    - in `test/app/settings.test.js`, add "a Fancy colour applies at once and survives a restart": a chosen sidebar
      colour, a tab colour and the selected pane's colour.
  - Verify: the new tests fail before the code and pass after; the Plain snapshot is unchanged; `npm test` passes.
  - Commit `feat(settings): choose the Fancy colours in a submenu`.

## 4. Documentation

- [ ] 4.1 README.
  - Content:
    - where README describes the Fancy style, say that each panel tab has its colour and every pane is in a box, the
      focused one in colour, and that this takes 2 columns and 1 row per pane;
    - in the Settings part, describe "Fancy colours ›" and what can be chosen.
  - Verify: `npm test` passes.
  - Commit `docs: describe the Fancy colours and the pane boxes`.

## Workflow follow-up

- agy audits each task before the next one starts.
- When the user approves merging, archive the change, then run `OPENSPEC_TELEMETRY=0 openspec validate --specs --strict`.
