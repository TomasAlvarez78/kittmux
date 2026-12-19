# alerts Specification

## Purpose

Sounds and desktop notifications when a session needs the user or finishes.

## Requirements

### Requirement: Sound when needed
A session that starts waiting for the user SHALL make a sound, also from a hidden workspace; finishing SHALL make a sound only if that setting is on. Needing the user SHALL replace the sound for finishing.

#### Scenario: Waiting in a hidden workspace
- **WHEN** a session in another workspace starts waiting
- **THEN** a sound plays

Tested by: `test/app/alerts.test.js` "alerts make a sound, also from a hidden workspace"; `test/system/files.test.js` "needing the user replaces the sound for finishing"

### Requirement: The sound that plays
On macOS, kittmux SHALL play the system's Ping and Glass sounds with `afplay`; elsewhere, or if that fails, it SHALL ring the terminal's bell.

#### Scenario: No player
- **WHEN** `afplay` isn't there
- **THEN** the bell rings

Tested by: `test/system/files.test.js` "without a sound player, alerts ring the bell", "a sound player that fails falls back to the bell"; `test/app/alerts.test.js` "alerts make a sound, also from a hidden workspace"

### Requirement: Notifications for what isn't seen
A desktop notification SHALL appear when a session needs the user or finishes, only if the user can't see that session, and SHALL say only the tool, the workspace and what happened. It SHALL use what each terminal supports, and ring the bell where it may have nothing.

#### Scenario: Looking at it
- **WHEN** the session the user is looking at starts waiting
- **THEN** no notification appears

Tested by: `test/app/alerts.test.js` "notifications appear only for sessions the user is not looking at"; `test/system/files.test.js` "notifications use what each terminal has, and ring the bell where it may have nothing"

### Requirement: Go to what needs the user
Ctrl+B then `o` SHALL go to the next session that's waiting, or else to one that's done, in any workspace.

#### Scenario: Jump
- **WHEN** a session in another workspace waits and the user presses Ctrl+B then `o`
- **THEN** that workspace and session are shown

Tested by: `test/app/alerts.test.js` "jumping to a waiting session keeps the done mark of the others"
