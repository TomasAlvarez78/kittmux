# Proposal

## Why

In the Files tab every file looks the same, so finding the Markdown, the code or the config in a folder means reading
each name. A short coloured tag before each name shows the kind of file at a glance.

## What Changes

- In the Fancy style, each file in the Files tab shows a 2-character tag before its name, in a colour of the theme:
  `js`, `ts`, `{}` (JSON), `md`, `py`, `ym` (YAML), `sh`, `<>` (HTML), `cs` (CSS), `im` (images), and a dim `··`
  for anything else. The kind comes from the file's extension.
- Folders keep their `▸` / `▾` mark, and all names in the list stay lined up.
- The Plain style does not change: it looks exactly as it does today.

Out of scope:

- Tags in the Plain style, a setting to turn them off, and any per-user list of types.
- Nerd Font logos or emoji: they need a special font or have a width that differs between terminals.
- Finding the kind of a file from its content, or tags anywhere else (the open file's title, the Plan tab).

This touches nothing in "What it must never do" of AGENTS.md: no network, no new dependency, no program started, and
it only uses the names the tab already lists.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `side-panel`: adds a requirement for the type tags in the Files tab in the Fancy style.

## Impact

- `src/ui/panel/files.js`: draws the tag before each file name.
- `src/ui/panel/index.js`: tells the Files tab whether the Fancy style is on.
- `src/ui/theme.js`: one colour per kind of file, from each theme's accents.
- Tests in `test/ui/panel.test.js`; the Plain snapshot `test/ui/plain.snapshot.json` must stay the same.
- README.md, the Files bullet.
