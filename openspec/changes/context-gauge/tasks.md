# Tasks

## 1. Reading the context used

- [x] 1.1 Add `context` and `measure(used, size)` to `Talk` in `src/agents/shared/talk.js` (reset with the rest), read the sum of Claude's three input counts from main `assistant` lines in `src/agents/claude/talk.js` (200k, or 1M past 200k), and Copilot's `session.usage_record` of the main conversation in `src/agents/copilot/talk.js`, and mark both tools `context: true` in their `index.js`. Add the test "the context used is read from Claude's and Copilot's logs" to `test/agents/talk.test.js`: a main line, one at 99,200 tokens that rounds to 50, one without the cache counts, a larger sidechain line that is ignored, one past 200k, a smaller one after a clear, a damaged usage that keeps the last good value, Copilot's own window and a record of another kind that is ignored, and null for Antigravity. Verify: the test fails before the code and passes after; `npm test` passes. Commit `feat(sessions): read how much context Claude and Copilot conversations use`.

## 2. The gauge in the title row

- [x] 2.1 Add `src/ui/gauge.js` with `gauge(percent)` and `drawGauge(grid, x, y, percent, t, room)`, and the test "the gauge fills a square for each fifth, in the colour of how full it is" in `test/ui/gauge.test.js`: 0, 9 (no square), 10 (one), 49, 50 (three, yellow), 62, 80, 81, 100 and 130 (five, shown as 130%), the colours of each, and nothing drawn when the room is short. Verify: the test fails before the file exists and passes after; `node --test test/architecture.test.js` passes; `npm test` passes. Commit `feat(ui): add a context gauge of five squares`.
- [x] 2.2 Make `Pane.findTopic` refresh the talk also when automatic names are off and say when the shown percent changed, add `Pane.context`, and draw the gauge in `Renderer#drawPane` after the status and scroll mark, with its room reserved before the topic. Add the test "a session's title row shows how much of its context is used" to `test/app/sessions.test.js` with the stand-in Claude: no gauge before an answer, `■■■□□ 62%` after one, it updates with automatic names off, it is redrawn when only the usage changed while the Prompts tab is open, and a narrow pane keeps the status and drops the gauge. Verify: the test fails before the code and passes after; `node --test test/ui/plain.test.js` passes without rewriting the snapshot; `npm test` passes. Commit `feat(sessions): show the context used in each session's title row`.

## 3. Documentation

- [ ] 3.1 In README.md, under Status, say what the gauge shows, its colours, which tools have it, and that Claude's window is taken as 200k until the conversation passes it. Verify: `npm test` passes. Commit `docs: describe the context gauge in the title row`.

## Workflow follow-up

- Each task is audited by agy before the next one.
- Before merging, agree with the user on the order with `fancy-colours`, and rebase on it if it is merged first.
- When the user approves merging, archive the change and run `OPENSPEC_TELEMETRY=0 openspec validate --specs --strict`.
