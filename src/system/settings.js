import fs from 'node:fs';
import path from 'node:path';

const bool = (value) => ({ type: 'bool', default: value });
const number = (value, min, max) => ({ type: 'number', default: value, min, max });
const file = (command) => ({ type: 'file', default: '', command });
const choice = (...options) => ({ type: 'choice', default: options[0][0], options });

/** The section of the Fancy colours, which Settings show in a submenu of their own. */
export const FANCY_COLOURS = 'Fancy colours';
const colour = (label) => ({
  section: FANCY_COLOURS, label,
  ...choice(['auto', 'From the style'], ['blue', 'Blue'], ['purple', 'Purple'], ['green', 'Green'], ['orange', 'Orange'], ['pink', 'Pink'], ['teal', 'Teal']),
});

/** Every setting, its default and what it accepts. Choices are [value, label]. */
export const SETTINGS = {
  mouse: { section: 'Mouse', label: 'Use the mouse', ...bool(true) },
  copyOnSelect: { section: 'Mouse', label: 'Copy text when selected', ...bool(true) },
  wheelLines: { section: 'Mouse', label: 'Lines per wheel step', ...number(3, 1, 10) },
  sidebar: { section: 'Sidebar', label: 'Show the sidebar', ...bool(true) },
  sidebarWidth: { section: 'Sidebar', label: 'Width', ...number(25, 20, 40) },
  waitingList: { section: 'Sidebar', label: 'Show the waiting list', ...bool(true) },
  keyReminder: { section: 'Sidebar', label: 'Show the key reminder', ...bool(true) },
  topics: { section: 'Sidebar', label: 'Name sessions by topic', ...bool(true) },
  panelWidth: { section: 'Side panel', label: 'Width', ...number(46, 24, 160) },
  usageTab: { section: 'Side panel', label: 'Show the Usage tab', ...bool(true) },
  note: { section: 'Side panel', label: 'Show the to-do note', ...bool(true) },
  noteHeight: { section: 'Side panel', label: 'To-do height, in %', ...number(40, 20, 80) },
  bellWaiting: { section: 'Alerts', label: 'Sound when a session needs you', ...bool(true) },
  bellDone: { section: 'Alerts', label: 'Sound when a session finishes', ...bool(false) },
  notifyWaiting: { section: 'Alerts', label: 'Notify when a session needs you', ...bool(true) },
  notifyDone: { section: 'Alerts', label: 'Notify when a session finishes', ...bool(true) },
  claudePath: { section: 'AI tools', label: 'Claude Code', ...file('claude') },
  copilotPath: { section: 'AI tools', label: 'Copilot CLI', ...file('copilot') },
  codexPath: { section: 'AI tools', label: 'Codex CLI', ...file('codex') },
  agyPath: { section: 'AI tools', label: 'Antigravity', ...file('agy') },
  theme: {
    section: 'Colours', label: 'Theme',
    ...choice(['terminal', 'Terminal'], ['catppuccin-mocha', 'Catppuccin Mocha'], ['tokyo-night', 'Tokyo Night'], ['gruvbox', 'Gruvbox'], ['nord', 'Nord']),
  },
  accent: {
    section: 'Colours', label: 'Accent',
    ...choice(['theme', 'From the theme'], ['blue', 'Blue'], ['purple', 'Purple'], ['green', 'Green'], ['orange', 'Orange'], ['pink', 'Pink'], ['teal', 'Teal']),
  },
  style: { section: 'Colours', label: 'Style', ...choice(['plain', 'Plain'], ['fancy', 'Fancy: boxes and colours']) },
  kittyMode: { section: 'Colours', label: 'Kitty mode', ...bool(false) },
  colourWorkspaces: colour('Workspaces'),
  colourSessions: colour('Sessions'),
  colourHistory: colour('History'),
  colourKeys: colour('Keys'),
  colourFiles: colour('Files'),
  colourPlan: colour('Plan'),
  colourPrompts: colour('Prompts'),
  colourAgents: colour('Agents'),
  colourUsage: colour('Usage'),
  colourSelected: colour('Selected session'),
  prefix: {
    section: 'Keys', label: 'Command key',
    ...choice(['\x02', 'Ctrl+B'], ['\x01', 'Ctrl+A'], ['\x07', 'Ctrl+G'], ['\x00', 'Ctrl+Space']),
  },
};

function isValid(def, value) {
  if (def.type === 'bool') return typeof value === 'boolean';
  if (def.type === 'number') return Number.isInteger(value) && value >= def.min && value <= def.max;
  if (def.type === 'file') return typeof value === 'string' && (value === '' || path.isAbsolute(value)) && !/\p{Cc}/u.test(value);
  return def.options.some(([v]) => v === value);
}

export class Settings {
  /** `store` supplies the folder and says whether this window may save. */
  constructor(store) {
    this.store = store;
    this.file = path.join(store.dir, 'settings.json');
    this.error = '';
    this.values = Object.fromEntries(Object.entries(SETTINGS).map(([key, def]) => [key, def.default]));
  }

  /** Reads the saved settings. Missing or invalid values keep their default. Returns a problem, or ''. */
  load() {
    let saved;
    try {
      saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (error) {
      return error.code === 'ENOENT' ? '' : `Settings couldn't be read, so the defaults are in use (${error.message})`;
    }
    for (const [key, def] of Object.entries(SETTINGS)) {
      if (isValid(def, saved?.[key])) this.values[key] = saved[key];
    }
    return '';
  }

  get(key) {
    return this.values[key];
  }

  /** The current value as shown to the user. */
  label(key) {
    const def = SETTINGS[key];
    const value = this.values[key];
    if (def.type === 'bool') return value ? 'On' : 'Off';
    if (def.type === 'file') return value || 'Automatic';
    return def.type === 'number' ? String(value) : def.options.find(([v]) => v === value)[1];
  }

  set(key, value) {
    if (!isValid(SETTINGS[key], value)) return;
    this.values[key] = value;
    try {
      this.store.write(this.file, this.values);
      this.error = '';
    } catch (error) {
      this.error = error.message; // The change still applies to this window.
    }
  }

  /** Where the user keeps some tools, as { command: file }. */
  toolPaths() {
    return Object.fromEntries(Object.entries(SETTINGS).filter(([key, def]) => def.type === 'file' && this.values[key])
      .map(([key, def]) => [def.command, this.values[key]]));
  }

  /** The colour chosen for each part of the Fancy style, as { workspaces: 'auto', … }. */
  fancyColours() {
    return Object.fromEntries(Object.entries(SETTINGS).filter(([, def]) => def.section === FANCY_COLOURS)
      .map(([key]) => [key.slice('colour'.length).toLowerCase(), this.values[key]]));
  }

  /** Moves to the next (1) or previous (-1) value. Numbers stop at their limits. Files have no next. */
  step(key, by) {
    const def = SETTINGS[key];
    const value = this.values[key];
    if (def.type === 'bool') this.set(key, !value);
    else if (def.type === 'number') this.set(key, value + by);
    else if (def.type === 'choice') {
      const n = def.options.length;
      const i = def.options.findIndex(([v]) => v === value);
      this.set(key, def.options[(i + by + n) % n][0]);
    }
  }
}
