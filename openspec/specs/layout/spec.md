# layout Specification

## Purpose

How panes share the window: splitting, closing, moving, resizing and zooming.

## Requirements

### Requirement: Panes fill the area
Panes SHALL fill the area without overlapping.

#### Scenario: Several splits
- **WHEN** the user splits panes in both directions
- **THEN** every cell of the area belongs to exactly one pane

Tested by: `test/app/layout.test.js` "panes fill the area without overlapping"

### Requirement: Split
Ctrl+B then `v` or `-` SHALL open a new session to the right or below; the direction SHALL be changeable after picking the tool, and new panes SHALL go where there is room.

#### Scenario: Change the direction
- **WHEN** the user splits to the right, then picks below after choosing the tool
- **THEN** the new pane opens below

Tested by: `test/app/sessions.test.js` "a split goes to the right or below, as chosen after the tool"; `test/app/layout.test.js` "new panes go where there is room"

### Requirement: Close gives space back
Closing a pane SHALL give its space to its neighbour.

#### Scenario: Close one of two
- **WHEN** one of two side-by-side panes is closed
- **THEN** the other takes the whole width

Tested by: `test/app/layout.test.js` "closing a pane gives its space to its neighbour"

### Requirement: Move between panes
Ctrl+B then `h j k l` or arrows SHALL move to the neighbouring pane, and `1` to `9` SHALL go to a session.

#### Scenario: Move right
- **WHEN** the user presses Ctrl+B then `l`
- **THEN** the pane to the right gets the keyboard

Tested by: `test/app/layout.test.js` "moves between neighbours"

### Requirement: Resize
Ctrl+B then `r` and the arrows, or dragging a divider, SHALL move the divider on the matching axis, keeping it between 10% and 90% of the space the two sides share.

#### Scenario: Resize to the limit
- **WHEN** the user keeps making a pane smaller
- **THEN** the divider stops at 10% of the shared space

Tested by: `test/app/layout.test.js` "resizing moves the divider on the matching axis, within limits"; `test/app/mouse.test.js` "drag to resize, wheel to scroll, select to copy"

### Requirement: Zoom
Ctrl+B then `z` SHALL make the focused pane fill the area until pressed again.

#### Scenario: Zoom and back
- **WHEN** the user presses Ctrl+B then `z` twice
- **THEN** the pane fills the area, then the layout is as before

Tested by: `test/app/sessions.test.js` "split, type, resize, zoom, quit and restore"
