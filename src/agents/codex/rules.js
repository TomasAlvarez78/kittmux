// Adapted from herdr (Apache-2.0), distribution/agent-detection/codex.toml
// at commit fc0f99a, version 2026.10.11.1.
// Converted to JavaScript by scripts/port-rules.py. See NOTICE.
export default [
  {
    id: 'osc_title_blocked',
    state: 'blocked',
    priority: 1100,
    region: 'osc_title',
    contains: ["action required"],
  },
  {
    id: 'osc_title_working',
    state: 'working',
    priority: 1050,
    region: 'osc_title',
    regex: [/(?:^| )[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏](?: |$)/u],
  },
  {
    id: 'transcript_viewer',
    state: 'unknown',
    priority: 1000,
    region: 'after_last_prompt_marker',
    skip: true,
    contains: ["↑/↓ to scroll", "pgup/pgdn to", "home/end to jump", "q to quit"],
    any: [
      { contains: ["esc to edit prev"] },
      { contains: ["esc/← to edit prev"] },
    ],
  },
  {
    id: 'trust_directory',
    state: 'blocked',
    priority: 950,
    region: 'top_non_empty_lines(20)',
    all: [
      { any: [
        { regex: [/(?<![\s\S])> You are in [^\r\n]+(?:\r?\n|$)/u] },
        { contains: ["folder access"] },
      ] },
      { any: [
        { regex: [/Do\s+you\s+trust\s+the\s+contents\s+of\s+this\s+directory\?/su] },
        { all: [
          { contains: ["trust this folder?", "codex can read, edit, and run files here"] },
          { any: [
            { contains: ["trust and continue"] },
            { contains: ["enter continue"] },
          ] },
        ] },
      ] },
    ],
  },
  {
    id: 'startup_update',
    state: 'blocked',
    priority: 950,
    region: 'bottom_non_empty_lines(20)',
    any: [
      { all: [
        { contains: ["update available!", "update now"] },
        { regex: [/Skip\s+until\s+next\s+version/u, /Press enter to continue\s*(?![\s\S])/u] },
      ] },
      { all: [
        { regex: [/^\s*Update\s+available\s+·/mu] },
        { regex: [/enter\s+continue\s+·\s+esc\s+skip\s*(?![\s\S])/u] },
      ] },
    ],
  },
  {
    id: 'live_strong_blocker',
    state: 'blocked',
    priority: 900,
    region: 'after_last_prompt_marker',
    any: [
      { contains: ["press enter to confirm or esc to cancel"] },
      { contains: ["enter to submit answer"] },
      { contains: ["enter to submit all"] },
      { contains: ["allow command?"] },
      { contains: ["all results", "filesystem only", "plugins"] },
    ],
  },
  {
    id: 'weak_blocker',
    state: 'blocked',
    priority: 600,
    region: 'whole_recent_without_current_prompt_marker',
    any: [
      { contains: ["[y/n]"] },
      { contains: ["yes (y)"] },
      { contains: ["do you want to"], any: [
        { contains: ["yes"] },
        { contains: ["❯"] },
      ] },
      { contains: ["would you like to"], any: [
        { contains: ["yes"] },
        { contains: ["❯"] },
      ] },
    ],
    not: [
      { regex: [/^›[⠁⠂⠄⠈⠐⠠⡀⢀][^\n]*(?:\n(?:[^•■✗✓\n][^\n]*)?)*(?![\s\S])/mu] },
    ],
  },
  {
    id: 'screen_working_fallback',
    state: 'working',
    priority: 500,
    region: 'before_current_prompt_marker',
    regex: [/^(?:[•◦][ \t]+)?[^\s›•◦■✗✓─][^\r\n]* \((?:[0-9]+[hm] )*[0-9]+s(?: • [^\r\n]+? to interrupt)?\)(?: · [^\r\n]*)?(?:\r?\n(?:[^•◦›■✗✓─\r\n][^\r\n]*|•[ \t]+(?:Queued\s+follow-up\s+inputs|Messages\s+to\s+be\s+submitted\s+after\s+next\s+tool\s+call(?:\s+\(press\s+[^\r\n]+?\s+to\s+interrupt\s+and\s+send\s+immediately\))?|Messages\s+to\s+be\s+submitted\s+at\s+end\s+of\s+turn)|›[⠁⠂⠄⠈⠐⠠⡀⢀][^\r\n]*)?)*\s*(?![\s\S])/mu],
    any: [
      { contains: [" to interrupt)"] },
      { contains: ["s)"] },
    ],
    not: [
      { lineRegex: [/^(?:[•◦][ \t]+)?Reconnect failed — check the endpoint, then relaunch \([0-9hms ]+\)$/u] },
    ],
  },
  {
    id: 'osc_title_idle',
    state: 'idle',
    priority: 100,
    region: 'osc_title',
    regex: [/\S/u],
    not: [
      { regex: [/(?:^| )[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏](?: |$)/u] },
      { contains: ["action required"] },
    ],
  },
];
