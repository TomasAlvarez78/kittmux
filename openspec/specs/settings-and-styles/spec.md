# settings-and-styles Specification

## Purpose

Settings, themes, the accent colour, and the Plain and Fancy styles.

## Requirements

### Requirement: Settings apply and last
Settings SHALL apply at once, be saved in `settings.json`, and survive a restart; invalid values and files SHALL fall back to the defaults, numbers SHALL stop at their limits and choices SHALL wrap around.

#### Scenario: Invalid value
- **WHEN** `settings.json` holds a theme that doesn't exist
- **THEN** the default theme is used

Tested by: `test/app/settings.test.js` "settings apply at once and survive a restart"; `test/system/settings.test.js` "saves changes and loads them again", "invalid values and files fall back to the defaults", "numbers stop at their limits and choices wrap around"

### Requirement: Readable at any size
The Settings dialog SHALL stay readable in a narrow window, keep the selected setting visible, and show the running version on its bottom edge when it fits.

#### Scenario: Tiny window
- **WHEN** the window is very small
- **THEN** the selected setting is still visible

Tested by: `test/ui/dialogs.test.js` "settings stay readable in a narrow window", "the selected setting is visible even in a tiny window", "settings show the version on the bottom edge, when it fits"

### Requirement: Themes
Every theme (Terminal, Catppuccin Mocha, Tokyo Night, Gruvbox, Nord) and accent SHALL define the same styles, and colour only kittmux's own parts.

#### Scenario: Change theme
- **WHEN** the user picks another theme
- **THEN** kittmux's parts change colour, and the programs inside don't

Tested by: `test/system/settings.test.js` "every theme and accent defines the same styles"

### Requirement: Plain stays the same
The Plain style SHALL be the default, and SHALL look exactly as it did, in characters, colours and click areas.

#### Scenario: Plain
- **WHEN** the style is Plain
- **THEN** every screen matches the saved snapshot

Tested by: `test/ui/plain.test.js` "the Plain style looks as it always did"; `test/system/settings.test.js` "the style is Plain unless Fancy is chosen"

### Requirement: Fancy style
The Fancy style SHALL add boxes and colours that stand out from the background (contrast at least 3:1 in the four themes with their own palette), colour pane titles by tool with a thicker line on the focused one, count the sessions in the last row, and not move anything a click finds in the panes, the side panel or the last row.

#### Scenario: Narrow window
- **WHEN** the last row has no room for the counts
- **THEN** the counts that need the user are kept first, and the zoom mark and Settings stay

Tested by: `test/ui/fancy.test.js` "in the Fancy style, the focused pane has a thicker line, and the last row counts the sessions", "the counts make way for messages, the zoom mark and narrow windows", "the Fancy style doesn't move what a click finds in the panes or the last row", "the Fancy side panel is a box, with the to-do in another, and clicks land where they did", "the Fancy side panel keeps its box whole at any width"; `test/system/settings.test.js` "the Fancy colours stand out from the background, in every area of every theme"

### Requirement: Kitty mode
Kitty mode SHALL be off by default, and its cats SHALL only sit where there is room, never on text, in sessions or in what is copied.

#### Scenario: Copy with cats on
- **WHEN** the user copies text from a session in Kitty mode
- **THEN** the copied text has no cats

Tested by: `test/ui/cats.test.js` "there are no cats unless they are asked for", "cats only sit where there is room, and never on the text"; `test/app/settings.test.js` "kitty mode has cats, but not in sessions or the clipboard"
