// Adapted from herdr (Apache-2.0), distribution/agent-detection/gemini.toml
// at commit fc0f99a, version 2026.06.10.1.
// Converted to JavaScript by scripts/port-rules.py. See NOTICE.
export default [
  {
    id: 'apply_or_allow_change',
    state: 'blocked',
    priority: 300,
    region: 'whole_recent',
    any: [
      { contains: ["│ apply this change"] },
      { contains: ["│ allow execution"] },
      { all: [
        { contains: ["yes"] },
        { any: [
          { contains: ["waiting for user confirmation"] },
          { contains: ["│ do you want to proceed"] },
          { contains: ["do you want to proceed?"] },
        ] },
      ] },
      { lineRegex: [/^\s*❯.*(yes|allow)/iu] },
    ],
  },
  {
    id: 'esc_cancel_working',
    state: 'working',
    priority: 100,
    region: 'whole_recent',
    contains: ["esc to cancel"],
  },
];
