# security Specification

## Purpose

kittmux must be safe to run on locked-down work computers. It has no network, no background service and nothing that
outlives its window, it starts few programs, and it keeps nothing of what the user sees or says.

## Requirements

### Requirement: No network
kittmux SHALL make no network or SSH connections and open no sockets. Only the AI tools inside it make their own.

#### Scenario: Code that uses the network
- **WHEN** any file in `src/` or `bin/` imports a Node module outside the allowed list (such as `node:net` or `node:http`), or calls `fetch`, `WebSocket` or `EventSource`
- **THEN** the architecture test fails

Tested by: `test/architecture.test.js` "the code follows its architecture", "each rule of the architecture finds what breaks it"

### Requirement: Only while its window is open
kittmux SHALL run only while its window is open: no background service, no autostart and no self-update.

#### Scenario: Closing the window
- **WHEN** the user quits or the window closes
- **THEN** every program kittmux started is stopped, and nothing of kittmux keeps running

#### Scenario: New code
- **WHEN** kittmux's code changes on disk
- **THEN** kittmux only offers to restart; it never downloads or installs anything

Tested by: `test/app/sessions.test.js` "closing the window saves the layout and stops the sessions"; `test/app/restart.test.js` "it offers to restart when its code changes, and only if the new code works"

### Requirement: Few programs started
Besides the sessions the user opens, kittmux SHALL start programs only from `bin/kittmux.js`, `src/app/update.js`, `src/agents/shared/usage.js` and `src/system/alert.js`.

#### Scenario: Another file starts a program
- **WHEN** a file not in that list imports `node:child_process`
- **THEN** the architecture test fails

Tested by: `test/architecture.test.js` "the code follows its architecture", "each rule of the architecture finds what breaks it"

### Requirement: The Usage tab runs the tools only to read limits
The Usage tab SHALL run `claude` and `agy` only to read their limits, only while it is open, and a setting SHALL switch it off.

#### Scenario: Usage tab off
- **WHEN** the Usage tab is switched off in the settings
- **THEN** the side panel doesn't offer it, and those commands are never run

Tested by: `test/app/side-panel.test.js` "the usage panel reads each tool, and copes when one fails"

### Requirement: Fixed dependencies
kittmux SHALL depend only on `node-pty`, `@xterm/headless` and `@xterm/addon-unicode11`, at pinned versions.

#### Scenario: A new package
- **WHEN** `package.json` lists any other dependency or dev dependency
- **THEN** the architecture test fails

Tested by: `test/architecture.test.js` "the code follows its architecture"

### Requirement: Nothing private is kept
kittmux SHALL save only settings, workspace names, session names the user typed, the layout, folders, tool names, conversation ids and daily usage amounts. It SHALL never save or log what was on screen or in a conversation, and never read login details.

#### Scenario: Saved state
- **WHEN** kittmux saves its state
- **THEN** the file holds the layout, folders, tool names and conversation ids, and no screen text or conversation text

Tested by: `test/app/state.test.js` "saves and loads"; `test/agents/activity.test.js` "daily totals outlive the logs"; `test/architecture.test.js` "the code follows its architecture", "each rule of the architecture finds what breaks it"

### Requirement: Reads only what it shows
The side panel SHALL write only the to-do file, and only after the user types in it. Everything else it SHALL only read. For subagents it SHALL read only Claude's note on each one and when its conversation last changed, never the conversation.

#### Scenario: A subagent's conversation can't be read
- **WHEN** a subagent's conversation file can't be read
- **THEN** the subagent is still listed, because only its note and the file's time are used

Tested by: `test/ui/note.test.js` "it only writes when there is something new, and keeps the format of the file"; `test/agents/subagents.test.js` "the conversation of a subagent is never read"

### Requirement: One window saves
Only one kittmux window SHALL save the state at a time; a second one is refused, or opens without saving with `--fresh`.

#### Scenario: A second window
- **WHEN** kittmux is already open and the user starts it again
- **THEN** the second one is refused, unless started with `--fresh`, which saves nothing

Tested by: `test/app/sessions.test.js` "a second window is refused, or opens unsaved with --fresh"; `test/app/state.test.js` "only one window saves, and a stale lock is replaced"
