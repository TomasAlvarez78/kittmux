# sidebar Specification

## Purpose

The sidebar: workspaces, sessions, history, the waiting list and the key reminder.

## Requirements

### Requirement: Lists
The sidebar SHALL list the workspaces, the sessions of the active one with their status, and a way into the history, and SHALL keep the active workspace and session in view at any size.

#### Scenario: Small window
- **WHEN** the window is very low
- **THEN** the active workspace and session are still shown

Tested by: `test/ui/dialogs.test.js` "the sidebar keeps the active workspace and session in view at any size"

### Requirement: Waiting list
The waiting list SHALL show the AI sessions of every opened workspace that aren't doing anything, those waiting for the user first, then done, then idle, the longest wait first; a click SHALL go to one.

#### Scenario: Two waiting
- **WHEN** two sessions wait for the user
- **THEN** the one waiting longer is listed first

Tested by: `test/ui/dialogs.test.js` "waiting sessions are ordered by need, then by time", "looking at finished work keeps the time it stopped"; `test/app/alerts.test.js` "the waiting list covers every workspace and goes to a session"

### Requirement: Bottom blocks give way
The waiting list and the key reminder SHALL never push out workspaces or sessions, and settings SHALL switch them off.

#### Scenario: Low window
- **WHEN** there isn't room for everything
- **THEN** the waiting list and reminder shrink or go first

Tested by: `test/ui/dialogs.test.js` "the bottom blocks never push out workspaces or sessions"; `test/app/alerts.test.js` "the waiting list covers every workspace and goes to a session"

### Requirement: Fancy sidebar
In the Fancy style, each part SHALL be in a box of its own colour, with waiting sessions in a box apart from done and idle ones; every box SHALL stay whole, and where they don't fit the Plain sidebar SHALL be drawn.

#### Scenario: Narrow sidebar
- **WHEN** the sidebar is narrower than the boxes need
- **THEN** the Plain sidebar is drawn

Tested by: `test/ui/dialogs.test.js` "the Fancy sidebar keeps every box whole, and the active session in view, at any size", "the Fancy sidebar puts sessions that wait apart from those that are done"

### Requirement: Hide the sidebar
Ctrl+B then `b` SHALL show or hide the sidebar.

#### Scenario: Hide
- **WHEN** the user presses Ctrl+B then `b`
- **THEN** the sidebar is hidden and the panes take its space

Tested by: `test/app/keys.test.js` "the sidebar hides and comes back, and the pane takes its room"
