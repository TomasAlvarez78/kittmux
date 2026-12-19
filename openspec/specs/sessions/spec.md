# sessions Specification

## Purpose

Sessions are the AI tools and shells kittmux runs, each in a pane: how they open, are named, end and continue.

## Requirements

### Requirement: Open a session
Ctrl+B then `c` SHALL open a new session of the tool the user picks (Claude Code, Copilot CLI, Codex CLI, Antigravity CLI or a shell) in the folder chosen in the folder browser.

#### Scenario: New Claude session
- **WHEN** the user picks Claude Code and a folder
- **THEN** Claude starts in that folder with a new conversation id that kittmux keeps

Tested by: `test/app/sessions.test.js` "sessions start in the folder chosen in the browser"

### Requirement: Start from the command line
`kittmux <tool>` SHALL reopen the saved sessions and add a new session of that tool in the current folder; an unknown tool SHALL be refused.

#### Scenario: Unknown command
- **WHEN** the user runs `kittmux something-else`
- **THEN** kittmux says `Unknown command`, opens nothing and exits with an error

Tested by: `test/app/sessions.test.js` "rejects unknown commands", "agent status, resume, and falling back to a new conversation"

### Requirement: Continue conversations
On restart, each Claude Code and Copilot pane SHALL continue the conversation it was in, also after `/resume` or `/clear`; Codex and Antigravity SHALL continue the latest one in their folder; shells SHALL start again in their folder.

#### Scenario: Changed conversation inside Claude
- **WHEN** the user runs `/resume` in a Claude pane and then restarts kittmux
- **THEN** the pane continues the conversation chosen with `/resume`

Tested by: `test/app/sessions.test.js` "agent status, resume, and falling back to a new conversation"; `test/app/history.test.js` "after changing conversation inside Claude, its plan and a restart follow"; `test/app/state.test.js` "resume commands"

### Requirement: Fall back to a new conversation
A resume that fails within 15 seconds SHALL start a new conversation in the same pane.

#### Scenario: Conversation gone
- **WHEN** the saved conversation can't be resumed and the tool exits at once
- **THEN** the pane starts the tool again with a new conversation

Tested by: `test/app/sessions.test.js` "agent status, resume, and falling back to a new conversation"

### Requirement: Resume from the history
The history SHALL list the 50 latest conversations each of Claude Code, Copilot and Antigravity, newest first, searchable, and Enter SHALL resume one in its own folder, or go to it if it's already open.

#### Scenario: Resume an earlier conversation
- **WHEN** the user picks a conversation in the history
- **THEN** it opens in its own folder, and is still that conversation after a restart

Tested by: `test/app/history.test.js` "an earlier conversation is resumed from the history, and stays after a restart"; `test/agents/history.test.js` "Claude conversations have a title and the folder they started in", "Copilot and Antigravity conversations", "an exact Antigravity conversation is resumed by its id"

### Requirement: Know which conversation a session is in
kittmux SHALL follow which conversation a running Claude or Copilot session is in, from Claude's note on the running session and from Copilot's log.

#### Scenario: Untrusted note
- **WHEN** Claude's note is left by an older process, belongs to another process, or is damaged
- **THEN** it is not used

Tested by: `test/agents/history.test.js` "the conversation a running Claude is in comes from its own note, if it can be trusted", "the conversation a running Copilot is in comes from its log"

### Requirement: Automatic names
Each Claude Code, Copilot and Antigravity session SHALL show what it's about without asking any AI: the tool's own title for Claude Code and Copilot, otherwise the most telling words of the first prompts. Codex, shells, and Antigravity sessions that share a folder SHALL have no automatic name. A name the user types SHALL win, and an empty one SHALL bring the automatic name back. A setting SHALL switch automatic names off.

#### Scenario: User names a session
- **WHEN** the user gives a session a name with Ctrl+B then `n`
- **THEN** that name is shown and saved, instead of the automatic one

Tested by: `test/app/sessions.test.js` "sessions are named by what they are about, unless the user names them"; `test/agents/talk.test.js` "names are the telling words of the first prompts"

### Requirement: Close a session
Ctrl+B then `x` SHALL close the focused pane and stop its program and the program's children.

#### Scenario: Program ignores the hang-up signal
- **WHEN** a pane is closed whose program ignores SIGHUP
- **THEN** it and its child are still stopped

Tested by: `test/app/layout.test.js` "closing a pane gives its space to its neighbour"; `test/terminal/session.test.js` "close ends a process that ignores SIGHUP, and its child"

### Requirement: Start programs safely on Windows
On Windows, kittmux SHALL start a tool's `.exe`, or its `.cmd` through `cmd.exe` with a quoted path, never an extensionless script, and SHALL refuse arguments that `cmd.exe` could interpret.

#### Scenario: Dangerous argument
- **WHEN** an argument for a `.cmd` contains characters `cmd.exe` would interpret
- **THEN** the program is not started

Tested by: `test/system/launch.test.js` "Windows: picks the .cmd shim, never the extensionless script", "Windows: .exe wins over .cmd in the same folder", "Windows: .cmd runs through cmd.exe with a quoted path", "Windows: arguments cmd.exe could interpret are refused", "relative PATH entries are ignored"

### Requirement: Find the AI tools
kittmux SHALL look for each tool first where Settings says, then on PATH, then in the folders its installer usually uses. Settings SHALL accept only full paths, to the program or its folder.

#### Scenario: Tool outside PATH
- **WHEN** Claude is installed only in its installer's folder
- **THEN** kittmux still finds it

Tested by: `test/system/tools.test.js` "Settings comes first, then PATH, then the usual folders", "a place can be the file or its folder", "only full paths are accepted in Settings", "Windows: Claude is found where its installer puts it, outside PATH"; `test/app/settings.test.js` "tools outside PATH are found, and Settings can say where one is"
