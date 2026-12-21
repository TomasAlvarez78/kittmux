# Design

## Context

`Files.draw()` in `src/ui/panel/files.js` writes each row as indent + mark + name, with the mark `▸ ` / `▾ ` for
folders and two spaces for files, in one style for the whole row. It does not know the style setting:
`Panel.draw()` in `src/ui/panel/index.js` reads `settings.get('style') === 'fancy'`, but only after drawing the view.
Colours per part already live in `fancy()` in `src/ui/theme.js` (`sections`, `tools`), built from each theme's accents
and from the terminal's own 16 colours for the "Terminal" theme. The Plain style is pinned by
`test/ui/plain.snapshot.json`, which includes a scene with the Files tab open.

## Goals / Non-Goals

**Goals:**
- Tags drawn only in the Fancy style; the Plain snapshot stays byte for byte the same.
- Colours that work in every theme, including "Terminal".

**Non-Goals:**
- A shared "file kinds" module for other parts of the window; the table stays inside the Files tab until something
  else needs it.

## Decisions

- **The kinds.** A small table in `files.js`, matched on the lower-case extension (`path.extname`):

  | Extensions | Tag | Colour |
  |---|---|---|
  | js jsx mjs cjs | `js` | orange |
  | ts tsx | `ts` | blue |
  | json | `{}` | teal |
  | md markdown mdx | `md` | purple |
  | py | `py` | green |
  | yaml yml | `ym` | teal |
  | sh bash zsh | `sh` | green |
  | html htm | `<>` | orange |
  | css | `cs` | blue |
  | png jpg jpeg gif svg webp | `im` | purple |
  | anything else, and no extension | `··` | dim |

  There are five accents for ten kinds, so some share a colour; the letters tell them apart. Pink is not used because
  it equals purple in some themes (the comment in `fancy()` already says so).
- **Colours in the theme.** `fancy()` gains `files: { js: color('orange'), … , other: dim }`, next to `tools`. Every
  theme, and the "Terminal" theme, gets them the same way the tool colours do. Alternative: colour names in
  `files.js` — rejected, because the UI never builds styles itself.
- **Telling Files the style.** `Panel.draw()` reads `fancy` before drawing the view and passes it as a fifth argument,
  `view.draw(grid, t, area, focused, fancy)`. The other tabs ignore it. Alternative: give `Files` the settings —
  rejected, it would need them only for this and hold a second way to read the style.
- **Layout.** In the Fancy style every row's prefix is 3 columns: `js ` for files, `▸  ` / `▾  ` for folders, so names
  line up at each depth. The row is drawn in two parts: the tag in its colour, then the rest as today. The selected
  row keeps one reversed style across tag and name, so the selection stays clear. The indent rule that keeps room for
  deep names is unchanged; `grid.text` cuts at the panel's width.

## Risks / Trade-offs

- [Colour alone means nothing to some users] → The tag is letters, so it reads without colour.
- [Two-letter tags for YAML and CSS (`ym`, `cs`) are less familiar] → Shown in the README list.
- [The Plain snapshot changes by mistake] → `test/ui/plain.test.js` fails on any change; it is not rewritten.
