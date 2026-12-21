# Spec Delta

## MODIFIED Requirements

### Requirement: Fancy style
The Fancy style SHALL add boxes and colours that stand out from the background (contrast at least 3:1 in the four themes with their own palette), colour pane titles by tool, count the sessions in the last row, and not move anything a click finds in the side panel or the last row; a click inside a session SHALL reach the same cell of its terminal.

#### Scenario: Narrow window
- **WHEN** the last row has no room for the counts
- **THEN** the counts that need the user are kept first, and the zoom mark and Settings stay

#### Scenario: A click inside a session
- **WHEN** the Fancy style is on and the user clicks a character shown in a session
- **THEN** the session gets the click on that same character

Tested by: `test/ui/fancy.test.js` "in the Fancy style, pane titles take their tool's colour, and the last row counts the sessions", "the counts make way for messages, the zoom mark and narrow windows", "the Fancy style doesn't move what a click finds in the side panel or the last row, and a click in a session reaches the same cell", "the Fancy side panel is a box, with the to-do in another, and clicks land where they did", "the Fancy side panel keeps its box whole at any width"; `test/system/settings.test.js` "the Fancy colours stand out from the background, in every area of every theme"

## ADDED Requirements

### Requirement: Pane boxes
In the Fancy style, every pane SHALL be drawn in a box, the focused one in the selected colour and the others in the border colour, so a session keeps its size when the focus moves. Changing the style SHALL resize the sessions to the space they have. The Plain style SHALL draw no boxes.

#### Scenario: The focus moves
- **WHEN** the Fancy style is on with two panes side by side and the user moves the focus to the other one
- **THEN** the newly focused box takes the selected colour, the other box becomes grey, and neither session changes size

#### Scenario: The panel has the keyboard
- **WHEN** the Fancy style is on and the side panel has the keyboard
- **THEN** no pane box is in the selected colour

#### Scenario: Plain to Fancy
- **WHEN** the user changes the style from Plain to Fancy
- **THEN** each session is resized to the inside of its box

Tested by: `test/ui/fancy.test.js` "in the Fancy style every pane is in a box, the focused one in the selected colour", "moving the focus doesn't resize a session in the Fancy style"; `test/app/settings.test.js` "changing the style resizes the sessions"

### Requirement: Fancy colours
Settings SHALL have a "Fancy colours" submenu that sets one colour for each sidebar part (Workspaces, Sessions, History, Keys), each side panel tab and the selected pane, from the theme's accents. Each SHALL default to the Fancy style's own colour, apply at once, and survive a restart. Waiting and Done SHALL keep their colours.

#### Scenario: Open the submenu
- **WHEN** the user picks "Fancy colours ›" in Settings
- **THEN** a list of the parts and their colours opens, and Esc goes back to Settings on that row

#### Scenario: Pick a colour
- **WHEN** the user sets Workspaces to green in the submenu
- **THEN** the Workspaces box is green at once, and still green after a restart

#### Scenario: The default
- **WHEN** no colour was chosen
- **THEN** every part has the colour the Fancy style gave it before

Tested by: `test/system/settings.test.js` "the Fancy colours start from the style's own, and accept only the theme's accents"; `test/ui/dialogs.test.js` "Settings open the Fancy colours in a submenu of their own"; `test/app/settings.test.js` "a Fancy colour applies at once and survives a restart"
