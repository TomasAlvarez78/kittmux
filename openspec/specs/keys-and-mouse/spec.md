# keys-and-mouse Specification

## Purpose

What the keyboard and the mouse do: the keys after Ctrl+B, the editing keys, clicks, the wheel, selection, and the folder browser.

## Requirements

### Requirement: Command key
After the command key (Ctrl+B by default), a box SHALL show what can follow, most useful first, and a click on a single key SHALL do what that key does. Pressing the command key again SHALL send it to the program.

#### Scenario: Click a key
- **WHEN** the user clicks `z` in the box
- **THEN** the pane is zoomed, as if `z` was pressed

Tested by: `test/app/keys.test.js` "the command key shows what can follow, and the keys can be clicked"; `test/ui/dialogs.test.js` "the key menu stays inside any window"; `test/app/keys.test.js` "the command key pressed twice reaches the program"

### Requirement: Reading keys
kittmux SHALL read keys sent the usual way and the new way, join sequences cut in half, deliver a lone Esc after a short wait, keep a paste as one piece even if it contains Ctrl+B, and switch the new way off on leaving.

#### Scenario: Paste with Ctrl+B
- **WHEN** the user pastes text that contains Ctrl+B
- **THEN** the program gets the whole paste, and no command runs

Tested by: `test/terminal/input.test.js` "splits keys, including the ones recorded by doctor --keys", "joins sequences cut in half", "a lone Esc arrives after a short wait", "a paste is one token, even in pieces and containing Ctrl+B", "colour replies are separated from typing", "adapts to the modes of the program"; `test/terminal/keys.test.js` "keys reported the new way become the usual ones", "usual keys are left as they are", "keys programs never got are ignored"; `test/app/keys.test.js` "keys reported the new way work everywhere, and it is switched off on leaving"

### Requirement: New lines in messages
Ctrl+Enter and Shift+Enter SHALL add a line to an AI tool's message, and work as Enter elsewhere.

#### Scenario: Shift+Enter in Claude
- **WHEN** the user presses Shift+Enter in Claude Code
- **THEN** a new line is added instead of sending

Tested by: `test/terminal/keys.test.js` "Ctrl+Enter and Shift+Enter are new lines, and Enter anywhere else"

### Requirement: Editing keys
Word and line movement and deletion SHALL work in AI tools, shells (with PowerShell's own), the to-do and text boxes, while full-screen programs get keys as they are.

#### Scenario: Alt+Backspace in a shell
- **WHEN** the user presses Alt+Backspace in a shell
- **THEN** the shell deletes a word

Tested by: `test/terminal/editing.test.js` "AI tools and shells get the editing keys they know", "PowerShell gets its own", "a text box has a cursor"; `test/app/keys.test.js` "editing keys work in shells and text boxes, and full-screen programs get them as they are"

### Requirement: Mouse
A click SHALL focus a pane or open what it hits (the topmost area wins), the wheel SHALL scroll the pane under the pointer, dragging a divider SHALL resize, and dragging inside a pane SHALL select and copy its text; programs that use the mouse SHALL receive it, and Alt SHALL select anyway.

#### Scenario: Alt+drag in Copilot
- **WHEN** the user drags with Alt in a program that uses the mouse
- **THEN** the text is selected instead of sent to the program

Tested by: `test/app/mouse.test.js` "everything clickable works", "drag to resize, wheel to scroll, select to copy", "a scrolled-back pane stays put when the scrollback is full", "drags end cleanly when something else happens", "programs that use the mouse receive it, and Alt selects anyway"; `test/terminal/mouse.test.js` "reads clicks, drags and the wheel", "sends programs only the events and format they asked for", "dragging a handle puts it under the pointer", "the topmost clickable area wins"

### Requirement: Selection and copy
Selection SHALL span lines, joining wrapped ones, double-click SHALL select a word, the selection SHALL follow its text as old lines are dropped, and copies SHALL keep no line numbers.

#### Scenario: Wrapped line
- **WHEN** the user selects a line that wraps
- **THEN** the copy has it as one line

Tested by: `test/terminal/mouse.test.js` "selects across lines, joining the wrapped ones", "selects whole words", "a selection follows its text as old lines are dropped"; `test/ui/markdown.test.js` "copied text has no line numbers, and wrapped lines are joined"

### Requirement: Folder browser
The folder browser SHALL show the full path Enter will use, complete names with Tab as far as certain, explain missing or unreadable folders, and fit any size.

#### Scenario: Tab
- **WHEN** the user types the start of a folder name shared by two folders and presses Tab
- **THEN** the name is completed only as far as both share

Tested by: `test/system/files.test.js` "folders are written and split the way people type them", "Tab completes as far as it is certain", "the folder browser always says where it leads", "folders that are missing or unreadable are explained", "the folder browser fits any size and keeps the highlight in view", "odd folders and names do not break the browser"
