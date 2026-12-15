import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { InputParser, encode } from '../src/input.js';

const parse = (...chunks) => {
  const tokens = [];
  const parser = new InputParser((t) => tokens.push(t));
  for (const c of chunks) parser.push(c);
  return tokens;
};
const raws = (tokens) => tokens.map((t) => t.raw);

test('splits keys, including the ones recorded by doctor --keys', () => {
  const keys = ['\r', '\x1b[27;2;13~', '\x1b\r', '\x02', '\x1b[Z', '\x1b[A', '\x1bOP', 'é', '漢', '😀'];
  assert.deepEqual(raws(parse(keys.join(''))), keys);
});

test('joins sequences cut in half', () => {
  assert.deepEqual(raws(parse('\x1b', '[', 'A')), ['\x1b[A']);
});

test('a lone Esc arrives after a short wait', async () => {
  const tokens = parse('\x1b');
  assert.deepEqual(tokens, []);
  await sleep(80);
  assert.deepEqual(raws(tokens), ['\x1b']);
});

test('a paste is one token, even in pieces and containing Ctrl+B', () => {
  assert.deepEqual(parse('a\x1b[200~one\n\x02tw', 'o\x1b[20', '1~b'), [
    { type: 'key', raw: 'a' }, { type: 'paste', text: 'one\n\x02two' }, { type: 'key', raw: 'b' },
  ]);
});

test('colour replies are separated from typing', () => {
  assert.deepEqual(parse('\x1b]11;rgb:1e1e/1e1e/2e2e\x1b\\x'), [
    { type: 'osc', data: '11;rgb:1e1e/1e1e/2e2e' }, { type: 'key', raw: 'x' },
  ]);
});

test('adapts to the modes of the program', () => {
  const key = { type: 'key', raw: '\x1b[A' };
  assert.equal(encode(key, {}), '\x1b[A');
  assert.equal(encode(key, { applicationCursorKeysMode: true }), '\x1bOA');
  const paste = { type: 'paste', text: 'a\nb' };
  assert.equal(encode(paste, {}), 'a\rb');
  assert.equal(encode(paste, { bracketedPasteMode: true }), '\x1b[200~a\nb\x1b[201~');
});
