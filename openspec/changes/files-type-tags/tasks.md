# Tasks

## 1. Type tags in the Files tab

- [x] 1.1 Add the `files` colours to `fancy()` in `src/ui/theme.js`, the kinds table and the Fancy-only tag drawing in `src/ui/panel/files.js`, and pass `fancy` from `Panel.draw()` to the view in `src/ui/panel/index.js`. Add the test "in the Fancy style, each file in Files has a tag for its kind" to `test/ui/panel.test.js` (known kinds with their colours in the "terminal" theme and in a palette theme such as "nord", an upper-case extension, `··` dim for an unknown one, the selected row reversed across tag and name, a folder lined up with a file, no tags in Plain), and run "every tab stays inside its area at any size" in the Fancy style too. Verify: the new test fails before the code and passes after; `node --test test/ui/plain.test.js` passes without rewriting the snapshot; `npm test` passes. Commit `feat(panel): show a coloured tag for each file's kind in Files`.

## 2. Documentation

- [x] 2.1 In README.md, add to the Files bullet that the Fancy style shows a tag for each file's kind, with the list of tags, and mention the tags where README describes the Fancy style. Verify: `npm test` passes. Commit `docs: describe the file kind tags in Files`.

## Workflow follow-up

- Each task is audited by agy before the next one.
- When the user approves merging, archive the change and run `OPENSPEC_TELEMETRY=0 openspec validate --specs --strict`.
