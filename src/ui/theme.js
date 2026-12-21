// Colours are official palette values. "Terminal" uses the terminal's own 16 colours instead.
const PALETTES = {
  'catppuccin-mocha': {
    main: '#1e1e2e', panel: '#181825', text: '#cdd6f4', dim: '#7f849c', border: '#45475a', accent: '#cba6f7',
    working: '#f9e2af', waiting: '#f38ba8', done: '#a6e3a1',
    accents: { blue: '#89b4fa', purple: '#cba6f7', green: '#a6e3a1', orange: '#fab387', pink: '#f5c2e7', teal: '#94e2d5' },
  },
  'tokyo-night': {
    main: '#1a1b26', panel: '#16161e', text: '#c0caf5', dim: '#737aa2', border: '#3b4261', accent: '#7aa2f7',
    working: '#e0af68', waiting: '#f7768e', done: '#9ece6a',
    accents: { blue: '#7aa2f7', purple: '#bb9af7', green: '#9ece6a', orange: '#ff9e64', pink: '#ff007c', teal: '#1abc9c' },
  },
  gruvbox: {
    main: '#282828', panel: '#1d2021', text: '#ebdbb2', dim: '#928374', border: '#504945', accent: '#fabd2f',
    working: '#fabd2f', waiting: '#fb4934', done: '#b8bb26',
    accents: { blue: '#83a598', purple: '#d3869b', green: '#b8bb26', orange: '#fe8019', pink: '#d3869b', teal: '#8ec07c' },
  },
  nord: {
    main: '#2e3440', panel: '#292e39', text: '#d8dee9', dim: '#7b88a1', border: '#4c566a', accent: '#88c0d0',
    working: '#ebcb8b', waiting: '#bf616a', done: '#a3be8c',
    accents: { blue: '#81a1c1', purple: '#b48ead', green: '#a3be8c', orange: '#d08770', pink: '#b48ead', teal: '#8fbcbb' },
  },
};
// Messages inside a pane sit on the terminal's own background, whatever the theme.
const terminal = { text: '', dim: '2', error: '31' };
const TERMINAL_ACCENTS = { theme: 34, blue: 34, purple: 35, green: 32, orange: 33, pink: 95, teal: 36 };

/**
 * The colours of the Fancy style: one for each part of the sidebar, each tab of the side panel, each AI tool, and each
 * kind of file in the Files tab. `color(name)` gives an accent of the theme. `colours` holds what the user chose in the
 * Fancy colours submenu, by part; the others keep their own. Purple and pink are the same in some themes, so the
 * style's own colours never use pink.
 */
const fancy = (color, waiting, done, dim, colours) => {
  const chosen = (part) => colours[part] && colours[part] !== 'auto' && colours[part];
  const pick = (part, own) => color(chosen(part) || own);
  return {
    sections: {
      workspaces: pick('workspaces', 'blue'), sessions: pick('sessions', 'purple'), history: pick('history', 'teal'),
      waiting, done, keys: pick('keys', 'orange'),
    },
    tabs: {
      files: pick('files', 'orange'), plan: pick('plan', 'purple'), prompts: pick('prompts', 'green'),
      agents: pick('agents', 'blue'), usage: pick('usage', 'teal'),
    },
    // The focused pane's box, or '' for its tool's colour.
    selected: chosen('selected') ? color(chosen('selected')) : '',
    tools: { claude: color('orange'), copilot: color('blue'), agy: color('green'), codex: color('purple'), shell: dim },
    // The tags before files in the Files tab. There are more kinds than accents, so some share one.
    files: {
      js: color('orange'), ts: color('blue'), json: color('teal'), md: color('purple'), py: color('green'),
      yaml: color('teal'), sh: color('green'), html: color('orange'), css: color('blue'), image: color('purple'),
      other: dim,
    },
  };
};

/** The last row while it shows a mode: every style is the same one. */
const barOf = (area, style) => Object.fromEntries(Object.entries(area).filter(([, v]) => typeof v === 'string').map(([k]) => [k, style]));

/** A style in bold. */
export const bold = (style) => (style.startsWith('1;') ? style : `1;${style}`);

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(';');

/** A colour `part` of the way from one to another. */
const mix = (from, to, part) => `#${[1, 3, 5].map((i) => {
  const [a, b] = [from, to].map((hex) => parseInt(hex.slice(i, i + 2), 16));
  return Math.round(a + (b - a) * part).toString(16).padStart(2, '0');
}).join('')}`;

/**
 * Returns the styles for each part of the window: { main, sidebar, dialog, bar, terminal }. `colours` are the Fancy
 * colours chosen by part, as `Settings.fancyColours()` gives them.
 * Styles are SGR parameters. `terminal` has only text, dim and error.
 */
export function createTheme(name, accent = 'theme', colours = {}) {
  const p = PALETTES[name];
  if (!p) {
    const a = TERMINAL_ACCENTS[accent];
    const area = {
      text: '', strong: '1', dim: '2', border: '2', accent: `${a}`, strongAccent: `1;${a}`,
      working: '33', waiting: '1;31', done: '1;32', error: '31', note: '33',
      shades: [22, 28, 34, 40].map((n) => `38;5;${n}`), // From a quiet day to a busy one.
      ...fancy((name) => `${TERMINAL_ACCENTS[name]}`, '1;31', '1;32', '2', colours),
    };
    const bar = barOf(area, '7');
    return { main: area, sidebar: area, dialog: area, bar, terminal };
  }
  const build = (bg) => {
    const fg = (color, bold = '') => `${bold}38;2;${rgb(color)};48;2;${rgb(bg)}`;
    const a = p.accents[accent] ?? p.accent;
    return {
      text: fg(p.text), strong: fg(p.text, '1;'), dim: fg(p.dim), border: fg(p.border), accent: fg(a), strongAccent: fg(a, '1;'),
      working: fg(p.working), waiting: fg(p.waiting, '1;'), done: fg(p.done, '1;'), error: fg(p.waiting), note: fg(p.working),
      shades: [0.35, 0.55, 0.77, 1].map((part) => fg(mix(bg, p.done, part))),
      ...fancy((name) => fg(p.accents[name]), fg(p.waiting, '1;'), fg(p.done, '1;'), fg(p.dim), colours),
    };
  };
  const main = build(p.main);
  const panel = build(p.panel);
  const bar = `38;2;${rgb(p.main)};48;2;${rgb(p.accents[accent] ?? p.accent)}`;
  return { main, sidebar: panel, dialog: panel, bar: barOf(main, bar), terminal };
}
