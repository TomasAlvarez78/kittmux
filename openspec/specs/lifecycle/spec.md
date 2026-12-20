# lifecycle Specification

## Purpose

Starting, checking, restarting for a new version, and quitting.

## Requirements

### Requirement: Show the version
`kittmux --version` and `-v` SHALL print the version without opening the window.

#### Scenario: Version
- **WHEN** the user runs `kittmux --version`
- **THEN** it prints `kittmux` and the version, and exits

Tested by: `test/system/version.test.js` "--version and -v show the version, without opening the window"

### Requirement: Check the computer
`kittmux doctor` SHALL check Node, terminal support and the AI tools, and `doctor --keys` SHALL show what each key and click sends.

#### Scenario: Doctor
- **WHEN** the user runs `kittmux doctor`
- **THEN** it reports Node, the terminal and where each tool was found

Tested by: `test/app/doctor.test.js` "doctor reports the system, the terminal and each tool"

### Requirement: Restart for new code
When its code changes, kittmux SHALL offer to restart in the last row, check first that the new code loads, and open the sessions again as after quitting.

#### Scenario: Broken new code
- **WHEN** the new code doesn't load
- **THEN** kittmux doesn't restart, and says why

Tested by: `test/app/restart.test.js` "it offers to restart when its code changes, and only if the new code works"

### Requirement: Quit and restore
Quitting SHALL save the layout and stop every session, and the next start SHALL reopen the same workspaces, panes and folders.

#### Scenario: Quit and start
- **WHEN** the user quits and starts kittmux again
- **THEN** the same workspaces and panes open

Tested by: `test/app/sessions.test.js` "closing the window saves the layout and stops the sessions", "split, type, resize, zoom, quit and restore"

### Requirement: Start empty
`kittmux --fresh` SHALL start with no sessions and keep the previous layout as `state.previous.json`.

#### Scenario: Fresh start
- **WHEN** the user runs `kittmux --fresh`
- **THEN** no saved session opens, and the earlier layout is kept aside

Tested by: `test/app/sessions.test.js` "--fresh starts empty, and keeps the saved layout aside"

### Requirement: Each system
The state folder and default shell SHALL follow each system: `%LOCALAPPDATA%\kittmux` on Windows, `$XDG_STATE_HOME/kittmux` on Linux when that is set, and `~/.local/state/kittmux` otherwise.

#### Scenario: Windows
- **WHEN** kittmux runs on Windows
- **THEN** it saves its state in `%LOCALAPPDATA%\kittmux`

Tested by: `test/system/platform.test.js` "state folder follows each system", "shells follow each system"

### Requirement: Draws correctly
kittmux SHALL draw frames and their changes correctly in a real terminal, including wide characters and colours.

#### Scenario: Wide character
- **WHEN** something is drawn over half of a wide character
- **THEN** the other half is blanked

Tested by: `test/ui/render.test.js` "measures and shortens text", "a frame and its changes draw correctly in a real terminal", "keeps colours and attributes when copying a pane", "drawing over half of a wide character blanks the other half"
