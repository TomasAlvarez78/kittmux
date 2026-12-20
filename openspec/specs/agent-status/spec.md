# agent-status Specification

## Purpose

How kittmux tells, from what each AI tool shows on screen, whether it is working, waiting, idle or done.

## Requirements

### Requirement: Status from the screen
kittmux SHALL tell each AI session's status (working, waiting for you, idle, done) from what the tool shows on screen, with rules per tool for Claude Code, Copilot CLI, Codex CLI and Antigravity CLI.

#### Scenario: Claude asks a question
- **WHEN** Claude Code shows a permission prompt
- **THEN** the session's status is waiting for you

Tested by: `test/terminal/detect.test.js` "every rule uses a known region", "Claude Code", "Copilot CLI", "Codex CLI", "Antigravity CLI"

### Requirement: Done means finished elsewhere
A session SHALL be marked done when it finishes while the user is in another pane, and SHALL keep that mark until looked at.

#### Scenario: Finish unseen
- **WHEN** a session stops working while the user is in another pane
- **THEN** it shows as done

Tested by: `test/app/alerts.test.js` "jumping to a waiting session keeps the done mark of the others"; `test/app/sessions.test.js` "agent status, resume, and falling back to a new conversation"

### Requirement: No status for shells
Shells, and AI tools started by hand inside a shell, SHALL get no status.

#### Scenario: Tool started in a shell
- **WHEN** the user runs `claude` inside a shell pane
- **THEN** the pane shows no status

Tested by: `test/app/sessions.test.js` "an AI tool started by hand in a shell gets no status"

### Requirement: Screen tracking
kittmux SHALL keep each pane's screen, title and exit code, and answer the program's cursor position queries.

#### Scenario: Program asks for the cursor
- **WHEN** a program asks where the cursor is
- **THEN** kittmux answers with the pane's cursor position

Tested by: `test/terminal/session.test.js` "tracks the screen, title and exit code", "answers cursor position queries"
