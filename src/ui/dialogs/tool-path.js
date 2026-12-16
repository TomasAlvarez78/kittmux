import os from 'node:os';
import path from 'node:path';
import { showFolder } from '../../system/files.js';
import { keyName } from '../../terminal/input.js';
import { box } from './box.js';
import { BROWSER_HEIGHT, FolderField } from './folder-field.js';

/** A file as a person would type it. */
export const showFile = (file) => showFolder(path.dirname(file)) + path.basename(file);

/** Asks where an AI tool is. Gives its file, '' to look for it automatically, or null for no change. */
export class ToolPath {
  constructor({ name, command, file, onDone }) {
    this.name = name;
    this.command = command;
    this.field = new FolderField(file ? path.dirname(file) : os.homedir(), command);
    this.before = this.field.text.value;
    this.onDone = onDone;
    this.error = '';
  }

  input(token) {
    this.error = '';
    const { field } = this;
    const key = token.type === 'key' ? keyName(token.raw) : '';
    if (key === 'ctrl+c') return true;
    if (key === 'esc') this.onDone(null);
    else if (key !== 'enter') {
      field.input(token);
      return false;
    } else if (field.index < 0 && !field.text.value.trim()) this.onDone('');
    else if (field.file) this.onDone(field.index < 0 && field.text.value === this.before ? null : field.file);
    else {
      if (field.index >= 0) field.click(field.names[field.index]);
      else this.error = `There's no ${this.command} here. Paste its path, or browse to its folder`;
      return false;
    }
    return true;
  }

  click(name) {
    this.error = '';
    this.field.click(name);
    return false;
  }

  draw(grid, t) {
    this.field.draw(grid, t, box(grid, t, `Where is ${this.name}?`, 70, BROWSER_HEIGHT), this.error);
  }
}
