# Proposal

## Why

An AI session gets worse and slower as its context window fills, and then compacts or stops. Today kittmux shows each
session's status, but not how full its context is, so the user only finds out by asking the tool.

## What Changes

- The title row of each Claude Code and Copilot session shows how much of its context window is used: five squares,
  filled for each fifth used, and the percent, such as `■■■□□ 62%`.
- The filled squares are green below 50%, yellow from 50% to 80%, and red above 80%. The empty ones are dim. Both
  styles show it, in the theme's own green, yellow and red.
- The number comes from the log the tool already writes, which kittmux already reads for names and the Prompts tab:
  the size of the last request of the main conversation. Copilot's log also says how big its window is. Claude's log
  doesn't, so it counts as 200k tokens, or 1M once the conversation is past 200k.
- It updates every few seconds while the session works, also when automatic names are switched off, and goes back to
  low after `/clear` or a compaction, with the next answer.
- In a narrow pane, the gauge gives way before the status: tool name, then status, then the gauge, then the topic,
  then the folder.
- Antigravity, Codex and shells show no gauge, because their logs don't say it. Nor does a session before its first
  answer.

Out of scope:

- A setting to switch it off, or to choose the drawing or the window size.
- Showing it in the sidebar, the panel or the last row.
- Tokens as a number, cost, or a warning when the context is nearly full.
- Antigravity and Codex.

This touches nothing in "What it must never do" of AGENTS.md: no network, no new dependency, no program started, and
only the logs kittmux already reads are read. Nothing is saved: the numbers stay in memory.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sessions`: a new requirement, "Context used in the title row".

## Impact

- `src/agents/shared/talk.js`: keeps the last context size read from the log.
- `src/agents/claude/talk.js`, `src/agents/copilot/talk.js`: read the size from their logs.
- `src/app/pane.js`: looks at the log every few seconds also when automatic names are off.
- `src/agents/claude/index.js`, `src/agents/copilot/index.js`: say that their logs give the context used.
- `src/ui/gauge.js` (new): draws the squares and the percent.
- `src/app/renderer.js`: a few lines in the title row. The `fancy-colours` change being written in parallel also
  changes the title row, so whichever is merged second is rebased on the other.
- Tests in `test/agents/talk.test.js`, `test/ui/gauge.test.js` (new) and `test/app/sessions.test.js`. The Plain
  snapshot `test/ui/plain.snapshot.json` stays the same, because its sessions have no logs.
- README.md: the Status section.
