# todo Specification

## Purpose

The to-do under the side panel's tabs: a TODO.md in the session's folder that saves itself.

## Requirements

### Requirement: Saves itself
The to-do SHALL be kept in the folder's `TODO.md` (or the to-do file it already has), created only once the user writes, and saved after the user stops typing, only when something changed and keeping the file's format.

#### Scenario: Nothing typed
- **WHEN** the user opens the to-do and types nothing
- **THEN** no file is created

Tested by: `test/app/side-panel.test.js` "the to-do saves itself in the folder of the session"; `test/ui/note.test.js` "it only writes when there is something new, and keeps the format of the file"

### Requirement: Never overwrite others' changes
A file changed by something else SHALL be shown in its new version, and if the user was typing, kittmux SHALL ask which to keep; text that can't be saved on closing SHALL be kept elsewhere.

#### Scenario: Both changed it
- **WHEN** the file changes on disk while the user is typing
- **THEN** kittmux asks which version to keep

Tested by: `test/ui/note.test.js` "a file changed by someone else is never overwritten without asking", "text that cannot be saved is kept elsewhere on closing", "the first change after the file is loaded again can be undone"

### Requirement: Editing
The to-do SHALL support typing, erasing, moving and selecting by letter, word and line, undo and redo, and lists that continue on Enter.

#### Scenario: Continue a list
- **WHEN** the user presses Enter on a list item
- **THEN** a new item starts; Enter on an empty item ends the list

Tested by: `test/ui/note.test.js` "typing, erasing, moving and undo", "lists continue on Enter and end on an empty item", "moving, deleting and selecting by word, line and text", "tabs count as they are shown, and a click starts another undo step", "the cursor and clicks land on the right letter at any size"

### Requirement: Leaves other files alone
Files over 200 KB, or that aren't UTF-8 text, SHALL not be edited.

#### Scenario: Binary file
- **WHEN** the to-do file isn't text
- **THEN** it can't be edited, and is never written

Tested by: `test/ui/note.test.js` "files that are not plain text are left alone"

### Requirement: Resize and hide
Dragging the to-do's line SHALL change its height, and `×` or Ctrl+B then `t` SHALL hide it.

#### Scenario: Drag the line
- **WHEN** the user drags the to-do's line up
- **THEN** the to-do gets taller

Tested by: `test/app/mouse.test.js` "everything clickable works"; `test/ui/fancy.test.js` "the Fancy side panel is a box, with the to-do in another, and clicks land where they did"
