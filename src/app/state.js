import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findAgent } from '../agents/index.js';
import { CONVERSATION } from '../agents/shared/history.js';
import { leaves } from './layout.js';
import { stateDir } from '../system/platform.js';

const VERSION = 2;

function isLayout(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.dir === undefined) return Number.isInteger(node.id);
  return ['row', 'col'].includes(node.dir) && node.ratio > 0 && node.ratio < 1
    && isLayout(node.a) && isLayout(node.b);
}

/** Tidies a workspace name. Returns '' if nothing usable is left. */
export const cleanName = (name) => name.replace(/\p{Cc}/gu, '').trim().slice(0, 40);

function checkWorkspace(w) {
  if (!Number.isInteger(w?.id) || !Array.isArray(w.panes)) throw new Error('bad workspace');
  if (typeof w.name !== 'string' || !cleanName(w.name) || typeof w.cwd !== 'string') throw new Error('bad workspace name or folder');
  for (const p of w.panes) {
    if (!Number.isInteger(p?.id) || typeof p.cwd !== 'string') throw new Error('bad pane');
    if (p.agent !== null && !findAgent(p.agent)) throw new Error(`unknown tool ${p.agent}`);
    // Conversation ids become command arguments, so accept nothing but a UUID.
    if (p.conversation !== null && !CONVERSATION.test(p.conversation)) {
      throw new Error('bad conversation id');
    }
  }
  if (w.layout !== null && !isLayout(w.layout)) throw new Error('bad layout');
  const ids = (list) => [...list].sort((a, b) => a - b).join();
  if (ids(leaves(w.layout)) !== ids(w.panes.map((p) => p.id))) throw new Error('layout and panes differ');
}

function validate(state) {
  if (state?.version !== VERSION || !Array.isArray(state.workspaces) || !state.workspaces.length) throw new Error('unknown format');
  state.workspaces.forEach(checkWorkspace);
  if (new Set(state.workspaces.map((w) => w.id)).size !== state.workspaces.length) throw new Error('repeated workspace');
  return state;
}

/** Version 1 had a single set of panes and kept the sidebar switch here. */
function upgrade({ layout, panes, focused, zoomed }) {
  const cwd = panes?.[0]?.cwd ?? os.homedir();
  return { version: VERSION, active: 1, workspaces: [{ id: 1, name: 'Main', cwd, layout, panes, focused, zoomed }] };
}

/** Saves the workspaces and which conversation each pane had. Never what was on screen. */
export class Store {
  constructor(dir = stateDir()) {
    this.dir = dir;
    this.file = path.join(dir, 'state.json');
    this.lockFile = path.join(dir, 'lock');
    this.locked = false;
  }

  /** Returns null if this window may save, or the process id of the window that already does. */
  lock() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        fs.writeFileSync(this.lockFile, String(process.pid), { flag: 'wx' });
        this.locked = true;
        return null;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      const pid = Number(fs.readFileSync(this.lockFile, 'utf8'));
      if (pid > 0 && isRunning(pid)) return pid;
      fs.rmSync(this.lockFile, { force: true }); // Left by a window that was killed.
    }
    throw new Error(`Couldn't create ${this.lockFile}`);
  }

  unlock() {
    if (this.locked) fs.rmSync(this.lockFile, { force: true });
    this.locked = false;
  }

  /** Returns { state, problem, sidebarHidden }. A file that can't be used is kept aside. */
  load() {
    let raw;
    try {
      raw = fs.readFileSync(this.file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return { state: null };
      throw error;
    }
    try {
      const saved = JSON.parse(raw);
      if (saved?.version !== 1) return { state: validate(saved) };
      const state = validate(upgrade(saved));
      fs.writeFileSync(path.join(this.dir, 'state.v1.json'), raw, { mode: 0o600 });
      return { state, sidebarHidden: saved.sidebar === false };
    } catch (error) {
      const aside = `${this.file}.bad`;
      fs.renameSync(this.file, aside);
      return { state: null, problem: `Saved layout couldn't be read (${error.message}); kept as ${aside}` };
    }
  }

  /** Keeps a copy of the saved layout before a --fresh start replaces it. */
  backup() {
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, path.join(this.dir, 'state.previous.json'));
  }

  save(state) {
    this.write(this.file, { version: VERSION, ...state });
  }

  /** Writes a JSON file in one step, if this window may save. */
  write(file, data) {
    if (!this.locked) return;
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(temp, file);
  }
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}
