# side-panel Specification

## Purpose

The side panel beside the sessions, which follows the focused one: Files, Plan, Prompts, Agents and Usage.

## Requirements

### Requirement: Follows the session
The panel SHALL show what belongs to the focused session, and SHALL stay inside its area at any size; Esc SHALL give the keyboard back to the session.

#### Scenario: Change session
- **WHEN** the user goes to another session
- **THEN** the panel shows that session's folder, plan, prompts or subagents

Tested by: `test/ui/panel.test.js` "every tab stays inside its area at any size", "a click on something that has just gone does nothing"; `test/app/side-panel.test.js` "the files panel shows folders and files beside the session", "the plan panel follows the session and its changes"

### Requirement: Files
The Files tab SHALL show the session's folder read-only, format Markdown, hide hidden files until `.` is pressed, and not show files over 1 MB or that aren't text.

#### Scenario: A file with control codes
- **WHEN** a file holds terminal control codes
- **THEN** they are never sent to the terminal

Tested by: `test/app/side-panel.test.js` "the files panel shows folders and files beside the session"; `test/ui/markdown.test.js` "inline formatting", "blocks", "tables fit, or become lists when there is no room", "nothing is ever wider than the space", "control codes in a file never reach the terminal"; `test/system/files.test.js` "files over 1 MB, or that are not text, are not shown"

### Requirement: File type tags
In the Fancy style, the Files tab SHALL show a 2-character tag before each file name, in a colour of the theme, that
says the kind of file from its extension, whatever its case. Folders SHALL keep their open or closed mark, and every
name in the list SHALL start in the same column at the same depth. The Plain style SHALL show no tags.

#### Scenario: A known kind of file
- **WHEN** the Fancy style is on and the folder holds `code.js`, `notes.md`, `data.json` and `tool.py`
- **THEN** their rows read `js code.js`, `md notes.md`, `{} data.json` and `py tool.py`, each tag in its own colour

#### Scenario: An unknown kind of file
- **WHEN** the Fancy style is on and the folder holds `LICENSE`
- **THEN** its row reads `·· LICENSE`, with the tag dim

#### Scenario: Folders and files line up
- **WHEN** the Fancy style is on and the folder holds the folder `docs` and the file `code.js`
- **THEN** `docs/` keeps its `▸` mark, and `docs/` and `code.js` start in the same column

#### Scenario: The Plain style
- **WHEN** the Plain style is on
- **THEN** the Files tab shows no tags and looks as it did before

#### Scenario: A narrow panel
- **WHEN** the Fancy style is on and the panel is only a few columns wide
- **THEN** every row with its tag stays inside the panel

Tested by: `test/ui/panel.test.js` "in the Fancy style, each file in Files has a tag for its kind", "every tab stays inside its area at any size"; `test/ui/plain.test.js` "the Plain style looks as it always did"

### Requirement: Tab colours
In the Fancy style, each tab name SHALL be in its own colour, the open one bold and underlined in it, and while the panel has the keyboard its box SHALL take the open tab's colour. The Plain style SHALL keep its tabs as they were.

#### Scenario: Open a tab
- **WHEN** the Fancy style is on and the user opens Plan with the panel focused
- **THEN** "Plan" is bold and underlined in its colour, the other tab names show in their own colours, and the panel's box is in Plan's colour

#### Scenario: The panel without the keyboard
- **WHEN** the Fancy style is on and a session has the keyboard
- **THEN** the panel's box is grey, and the tab names keep their colours

Tested by: `test/ui/panel.test.js` "in the Fancy style, each tab has its colour, and the focused panel takes the open one's"; `test/ui/plain.test.js` "the Plain style looks as it always did"

### Requirement: Plan
The Plan tab SHALL show the plan written by the session's tool (Claude Code, Copilot or Antigravity), updated as it changes, with a choice when there are several.

#### Scenario: Plan changes
- **WHEN** the tool rewrites its plan
- **THEN** the tab shows the new text

Tested by: `test/app/side-panel.test.js` "the plan panel follows the session and its changes"; `test/agents/plans.test.js` "Claude plans with older names are found through the transcript", "an empty Copilot plan is no plan", "Antigravity plans come from the conversation used last in the folder"

### Requirement: Prompts
The Prompts tab SHALL list what the user asked in the session's conversation, newest first, and open one with its answer, without moving the session. For Antigravity it SHALL show only the prompts, and Codex SHALL have none.

#### Scenario: Open a prompt
- **WHEN** the user opens a prompt
- **THEN** it is shown with its answer, and left and right go to older and newer ones

Tested by: `test/ui/panel.test.js` "the prompts of a session, with their answers"; `test/agents/talk.test.js` "a Claude conversation is read as it grows", "Copilot and Antigravity conversations"

### Requirement: Agents
The Agents tab SHALL list the subagents of the focused Claude session, running ones first, then the newest, with type, description, status and when each last did something; one unfinished and quiet for 10 minutes SHALL show as stopped. It SHALL only look, never send anything.

#### Scenario: Subagent finishes
- **WHEN** a running subagent finishes
- **THEN** it shows as done

Tested by: `test/ui/panel.test.js` "the subagents of a session, newest first, and scrolled when there are too many"; `test/app/side-panel.test.js` "the agents panel shows the subagents of the Claude session"; `test/agents/subagents.test.js` "Claude subagents are listed newest first, running or done", "a subagent that went quiet without finishing has stopped", "notes that are broken, half written, too big or of another shape are left out"

### Requirement: Usage
The Usage tab SHALL show how much of each tool's limits is used, read when opened, on `r`, and every 5 minutes while open; a failure in one tool SHALL not hide the others, and an unknown format SHALL be an error, not a zero.

#### Scenario: One tool fails
- **WHEN** reading one tool's usage fails
- **THEN** the others are still shown, with an error for that one

Tested by: `test/app/side-panel.test.js` "the usage panel reads each tool, and copes when one fails"; `test/ui/panel.test.js` "usage above the limit is a full bar"; `test/agents/plans.test.js` "usage in an unknown format is an error, not a zero", "Copilot credits are added up by day, once each"

### Requirement: Daily activity
The Usage tab SHALL show one square per day for each tool, from this computer's logs, and SHALL keep the daily totals after the tools delete old logs.

#### Scenario: Click a day
- **WHEN** the user clicks a day's square
- **THEN** its amount is shown

Tested by: `test/agents/activity.test.js` "Claude tokens: copies count once, days change at local midnight, cache reads are left out", "Copilot credits per day", "Antigravity tokens, and a format that changes", "daily totals outlive the logs", "the calendar has whole weeks from Monday, with no day missing or repeated", "amounts are short"; `test/ui/panel.test.js` "the daily graph fits any width, and a click on a day shows its amount"
