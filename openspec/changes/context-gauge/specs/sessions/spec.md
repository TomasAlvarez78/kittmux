# Spec Delta

## ADDED Requirements

### Requirement: Context used in the title row
The title row of each Claude Code and Copilot session SHALL show how much of its context window the conversation
uses, as five squares, one filled for each fifth (rounded), and the percent: green below 50%, yellow from 50% to 80%,
red above. It SHALL come from the main conversation's last request in the tool's own log, and update while the session
runs, also with automatic names off. Sessions whose logs don't give it SHALL show no gauge.

#### Scenario: Claude at 62%
- **WHEN** the last answer of a Claude Code conversation used 124,000 tokens of input, against a 200k window
- **THEN** its title row shows `■■■□□ 62%`, the filled squares in yellow

#### Scenario: Past 200k
- **WHEN** a Claude Code conversation's last request used 300,000 tokens
- **THEN** it counts against 1M instead of 200k, and the title row shows `■■□□□ 30%` in green

#### Scenario: Copilot's own window
- **WHEN** Copilot's log says a request used 820,000 tokens of a 922,000 window
- **THEN** the title row shows `■■■■□ 89%` in red

#### Scenario: Helpers don't count
- **WHEN** a helper of the conversation (a Claude subagent) writes a larger request to the log
- **THEN** the gauge still shows the main conversation's last request

#### Scenario: After clear
- **WHEN** the user clears or compacts the conversation and the next answer uses fewer tokens
- **THEN** the gauge goes down to match

#### Scenario: No data
- **WHEN** a session is Antigravity, Codex or a shell, or hasn't answered yet
- **THEN** its title row has no gauge

#### Scenario: Narrow pane
- **WHEN** a pane is too narrow for the name, the status and the gauge
- **THEN** the gauge is left out and the status is still shown

Tested by: `test/agents/talk.test.js` "the context used is read from Claude's and Copilot's logs"; `test/ui/gauge.test.js` "the gauge fills a square for each fifth, in the colour of how full it is"; `test/app/sessions.test.js` "a session's title row shows how much of its context is used"; `test/ui/fancy.test.js` "in the Fancy style, the context gauge stays inside the pane's box"
