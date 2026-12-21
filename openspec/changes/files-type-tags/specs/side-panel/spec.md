## ADDED Requirements

### Requirement: File type tags
In the Fancy style, the Files tab SHALL show a 2-character tag before each file name, in a colour of the theme, that
says the kind of file from its extension, whatever its case. Folders SHALL keep their open or closed mark, and every
name in the list SHALL start in the same column at the same depth. The Plain style SHALL show no tags.

#### Scenario: A known kind of file
- **WHEN** the Fancy style is on and the folder holds `code.js`, `notes.md`, `data.json` and `tool.py`
- **THEN** their rows read `js code.js`, `md notes.md`, `{} data.json` and `py tool.py`, each tag in its own colour

#### Scenario: An unknown kind of file
- **WHEN** the Fancy style is on and the folder holds `LICENSE`
- **THEN** its row reads `·· LICENSE`, with the tag dim

#### Scenario: Folders and files line up
- **WHEN** the Fancy style is on and the folder holds the folder `docs` and the file `code.js`
- **THEN** `docs/` keeps its `▸` mark, and `docs/` and `code.js` start in the same column

#### Scenario: The Plain style
- **WHEN** the Plain style is on
- **THEN** the Files tab shows no tags and looks as it did before

#### Scenario: A narrow panel
- **WHEN** the Fancy style is on and the panel is only a few columns wide
- **THEN** every row with its tag stays inside the panel

Tested by: `test/ui/panel.test.js` "in the Fancy style, each file in Files has a tag for its kind", "every tab stays inside its area at any size"; `test/ui/plain.test.js` "the Plain style looks as it always did"
