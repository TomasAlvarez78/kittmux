import fs from 'node:fs';

// Reading the tools' own logs, which may be long, damaged or still being written.

const MAX_READ = 4 * 1024 * 1024; // How much of the end of a long log is searched.

/** The bytes of a file from a position on, skipping what's more than `most` from the end. */
export function readFrom(file, position, most = MAX_READ) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(fd);
    const start = Math.max(position <= size ? position : 0, size - most);
    const data = Buffer.alloc(Math.max(0, size - start));
    fs.readSync(fd, data, 0, data.length, start);
    return { data, size };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const PART = 64 * 1024;

/** The whole lines at the start and end of a file, which may be very long. */
export function ends(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const { size } = fs.fstatSync(fd);
    const read = (start, length) => {
      const data = Buffer.alloc(length);
      return data.toString('utf8', 0, fs.readSync(fd, data, 0, length, start));
    };
    if (size <= PART * 2) {
      const all = read(0, size).split('\n');
      return { head: all, tail: all };
    }
    return { head: read(0, PART).split('\n').slice(0, -1), tail: read(size - PART, PART).split('\n').slice(1) };
  } finally {
    fs.closeSync(fd);
  }
}

/** Parses the lines that mention something, skipping damaged ones. */
export const parse = (lines, mention) => lines.filter((l) => l.includes(mention)).flatMap((l) => {
  try {
    return [JSON.parse(l) ?? {}];
  } catch {
    return [];
  }
});

/** The names in a folder, or none if there's no such folder. */
export const list = (folder) => {
  try {
    return fs.readdirSync(folder);
  } catch {
    return []; // Not used yet.
  }
};
