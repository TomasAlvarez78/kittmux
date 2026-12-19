# workspaces Specification

## Purpose

Workspaces group sessions, each with its own name, folder, panes and layout.

## Requirements

### Requirement: Separate workspaces
Each workspace SHALL keep its own sessions and layout, and hidden workspaces SHALL keep running.

#### Scenario: Switch workspace
- **WHEN** the user switches to another workspace with Ctrl+B then `w`
- **THEN** the other workspace's sessions are shown, and the first one's keep running

Tested by: `test/app/sessions.test.js` "workspaces keep their own sessions, which go on running when hidden"

### Requirement: Manage workspaces
Ctrl+B then `N`, `W` and `D` SHALL create, rename and close a workspace.

#### Scenario: New workspace
- **WHEN** the user presses Ctrl+B then `N`
- **THEN** an empty workspace is created and shown

Tested by: `test/app/sessions.test.js` "workspaces keep their own sessions, which go on running when hidden"

### Requirement: Start only what is used
On start, only the workspace used last SHALL start its sessions; the others SHALL start when first opened.

#### Scenario: Restart with two workspaces
- **WHEN** kittmux starts with two saved workspaces
- **THEN** only the last used one starts its programs

Tested by: `test/app/sessions.test.js` "workspaces keep their own sessions, which go on running when hidden"

### Requirement: Saved state
Workspaces, panes, folders and layout SHALL be saved and opened again on the next start. Older saved files SHALL be converted, and unusable ones kept aside.

#### Scenario: Unusable state file
- **WHEN** the saved file can't be read
- **THEN** it is kept aside, and kittmux starts empty

Tested by: `test/app/state.test.js` "saves and loads", "version 1 becomes one workspace, and the old file is kept", "unusable files are kept aside"; `test/app/sessions.test.js` "a layout saved by version 0.2 opens as the Main workspace"
