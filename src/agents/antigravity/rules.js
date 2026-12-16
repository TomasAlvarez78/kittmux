// Adapted from herdr (Apache-2.0), distribution/agent-detection/antigravity.toml
// at commit fc0f99a, version 2026.10.05.1.
// Converted to JavaScript by scripts/port-rules.py. See NOTICE.
export default [
  {
    id: 'permission_prompt',
    state: 'blocked',
    priority: 300,
    region: 'bottom_non_empty_lines(2)',
    contains: ["navigate", "tab amend"],
  },
  {
    id: 'question_prompt',
    state: 'blocked',
    priority: 290,
    region: 'bottom_non_empty_lines(2)',
    contains: ["navigate", "esc skip"],
  },
  {
    id: 'trust_prompt',
    state: 'blocked',
    priority: 280,
    region: 'bottom_non_empty_lines(8)',
    contains: ["do you trust the contents of this project?", "yes, i trust this folder", "enter confirm"],
  },
  {
    id: 'legacy_permission_prompt',
    state: 'blocked',
    priority: 270,
    region: 'whole_recent',
    contains: ["requesting permission for:"],
    any: [
      { contains: ["do you want to proceed?"] },
      { contains: ["tab amend", "edit command"] },
    ],
  },
  {
    id: 'esc_cancel_footer_working',
    state: 'working',
    priority: 110,
    region: 'bottom_non_empty_lines(2)',
    regex: [/^\s*─{3,}\s*esc to cancel\b/mu],
  },
  {
    id: 'spinner_working',
    state: 'working',
    priority: 100,
    region: 'bottom_non_empty_lines(12)',
    lineRegex: [/^\s*[\u2801-\u28FF]+\s+\S/u],
  },
];
