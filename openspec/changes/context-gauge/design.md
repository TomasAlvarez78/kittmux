# Design

## Context

`Talk` (`src/agents/shared/talk.js`) already reads each Claude Code and Copilot session's log as it grows, line by
line, for the session's name and the Prompts tab. Each tool's `talk.js` says which lines matter (`mentions`) and reads
them (`read`). `Pane.findTopic` refreshes it, every 2 seconds from `Workspaces.findTopics`, but only while automatic
names are on. The title row is drawn by `Renderer#drawPane`: number and tool, topic, status, scroll mark, folder.

What the logs hold today (read on this computer, and undocumented, so read with care):

- Claude: each `assistant` line has `message.usage` with `input_tokens`, `cache_read_input_tokens` and
  `cache_creation_input_tokens`. Their sum is what the request sent, which is the context used. Lines with
  `isSidechain` are helpers. There is no window size and the `model` has no `[1m]` mark.
- Copilot: each `session.usage_record` line has `data.usage.inputTokens` and `data.usage.maxPromptTokens`, and
  `interactionType: "conversation-agent"` for the main conversation.

## Goals / Non-Goals

**Goals:**
- Show the number with no new file read, no new timer and nothing saved.
- Keep the change to `renderer.js` small, since `fancy-colours` also changes the title row.

**Non-Goals:**
- Knowing Claude's window exactly. kittmux can't, without reading Claude's settings.

## Decisions

- **`Talk` keeps `context`**, `{ used, size }` or null, reset with the rest when the log is another or written again.
  `talk.measure(used, size)` sets it only for positive finite numbers, so a damaged line leaves the last good one. The
  last line read wins, so `/clear` and compaction correct it with the next answer. Alternative: a separate reader per
  tool. Rejected: it would read the same file twice.
- **Claude's window** is 200k, or 1M once `used` is past 200k. Wrong only for a 1M session under 200k, which then
  shows more than it uses. The user chose this over a setting or tokens only.
- **Copilot** reads `session.usage_record` only when `interactionType` is `conversation-agent`; `mentions` gains
  `"session\.usage_record"`. Its window is `maxPromptTokens`.
- **Refresh when names are off**: `Pane.findTopic(on, shared)` refreshes the talk whenever the session runs and its
  tool has a talk, and only then decides whether a topic is shown. It returns whether the topic or the shown percent
  changed, so `findTopics()` still asks for a frame only when something on screen changed. The Prompts tab already
  refreshes the same object, so nothing else changes. `Pane.context` is the share, 0 to 1, or null.
- **`src/ui/gauge.js`**: `gauge(share)` returns `{ text, filled, level }` (`level` is `done`, `working` or
  `waiting`, the theme's green, yellow and red), and `drawGauge(grid, x, y, share, t, room)` draws
  `■■■□□ 62% ` and returns the next x, or draws nothing and returns x when `room` is too small. Pure, in `ui`, so
  it imports nothing and is tested alone. Squares: `Math.round(share * 5)`; percent: `Math.round(share * 100)`,
  both capped at the full gauge.
- **Order in the title row**: name, then the topic gets the room left after the status **and** the gauge, then
  status, scroll mark, gauge, folder. Reserving the gauge's width with the status keeps a long topic from hiding it.
  When even that doesn't fit, the gauge is drawn only if the room after the status allows it.
- **Both styles**: the theme's Plain set has `done`, `working`, `waiting` and `dim`, so no theme change. The Plain
  snapshot's sessions have no logs, so it doesn't change.

## Risks / Trade-offs

- [A tool changes its log] → `measure` ignores what it can't read, so the gauge disappears instead of showing nonsense.
- [A 1M Claude session shows too much under 200k] → accepted by the user; said in README.
- [Conflict with `fancy-colours` in `#drawPane`] → the gauge is one call there; the second change merged rebases.
- [A shared Antigravity folder] → Antigravity has no context in its log, so nothing to show.
