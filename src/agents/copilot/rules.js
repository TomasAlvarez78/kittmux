// Adapted from herdr (Apache-2.0), distribution/agent-detection/github-copilot.toml
// at commit fc0f99a, version 2026.12.05.2.
// Converted to JavaScript by scripts/port-rules.py. See NOTICE.
export default [
  {
    id: 'selection_blocker',
    state: 'blocked',
    priority: 300,
    region: 'whole_recent',
    any: [
      { regex: [/^[\x20\t│║|]*(?:[^│║|·•,\r\n]+[·•,|][\x20\t]*)*\be\r?\n?n\r?\n?t\r?\n?e\r?\n?r(?:[\x20\t]+|[\x20\t]*\r?\n[\x20\t]*)(?:(?:to[\x20\t]+)?s\r?\n?e\r?\n?l\r?\n?e\r?\n?c\r?\n?t|to[\x20\t]+(?:confirm|submit)|accept)\b[\x20\t]*(?:[·•,|][^│║|·•,\r\n]+)*[\x20\t]*(?:[·•,|][\x20\t]*|[\x20\t]+|[\x20\t│║|·•,]*\r?\n[\x20\t│║|·•,]*(?:[^│║|·•,\r\n]+[·•,|][\x20\t]*)*)\be\r?\n?s\r?\n?c(?:[\x20\t]+|[\x20\t]*\r?\n[\x20\t]*)(?:to[\x20\t]+)?c\r?\n?a\r?\n?n\r?\n?c\r?\n?e\r?\n?l\b[\x20\t]*(?:[·•,│║|]|$)/imu] },
      { regex: [/^[\x20\t│║|]*(?:[^│║|·•,\r\n]+[·•,|][\x20\t]*)*\be\r?\n?s\r?\n?c(?:[\x20\t]+|[\x20\t]*\r?\n[\x20\t]*)(?:to[\x20\t]+)?c\r?\n?a\r?\n?n\r?\n?c\r?\n?e\r?\n?l\b[\x20\t]*(?:[·•,|][^│║|·•,\r\n]+)*[\x20\t]*(?:[·•,|][\x20\t]*|[\x20\t]+|[\x20\t│║|·•,]*\r?\n[\x20\t│║|·•,]*(?:[^│║|·•,\r\n]+[·•,|][\x20\t]*)*)\be\r?\n?n\r?\n?t\r?\n?e\r?\n?r(?:[\x20\t]+|[\x20\t]*\r?\n[\x20\t]*)(?:(?:to[\x20\t]+)?s\r?\n?e\r?\n?l\r?\n?e\r?\n?c\r?\n?t|to[\x20\t]+(?:confirm|submit)|accept)\b[\x20\t]*(?:[·•,│║|]|$)/imu] },
    ],
  },
  {
    id: 'background_agents_working',
    state: 'working',
    priority: 110,
    region: 'bottom_non_empty_lines(14)',
    lineRegex: [/^\s*(?:[a-z][a-z0-9 -]{0,20}\s*·\s*)*[◎◉●○\u2801-\u28ff]\s+Waiting for background agents(?:\s|·|$)/iu],
  },
  {
    id: 'working_cancel_hint',
    state: 'working',
    priority: 100,
    region: 'whole_recent',
    any: [
      { contains: ["esc to cancel"] },
      { contains: ["esc cancel"] },
      { contains: ["esc again to cancel"] },
      { contains: ["esc interrupt"] },
    ],
  },
  {
    id: 'working_interrupt_footer',
    state: 'working',
    priority: 105,
    region: 'bottom_non_empty_lines(14)',
    regex: [/^[ \t]*(?:[a-z][a-z0-9 -]{0,20}[ \t]*·[ \t]*)*[◎◉●○\u2801-\u28ff][ \t]+\S[^\r\n]*?(?:[ \t(]+|\r?\n[ \t]*(?:·[ \t]*)?(?:\d+(?:\.\d+)? [KMG]?i?B[ \t]+)?\(?)(?:ctrl\+c|esc esc)[ \t]+interrupt\b/imu],
  },
];
