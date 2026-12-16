import assert from 'node:assert/strict';
import test from 'node:test';
import { agents } from '../../src/agents/index.js';
import { InputParser, keyName } from '../../src/terminal/input.js';
import { usualKey } from '../../src/terminal/keys.js';

const code = (ch) => ch.codePointAt(0);
const sent = (ch, mods, shifted = '', base = '') => `\x1b[${code(ch)}${shifted || base ? `:${shifted && code(shifted)}` : ''}${base ? `:${code(base)}` : ''};${mods + 1}u`;

test('keys reported the new way become the usual ones', () => {
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(97 + i);
    const ctrl = String.fromCharCode(i + 1);
    assert.equal(usualKey(sent(ch, 4)).raw, ctrl);
    assert.equal(usualKey(sent(ch, 2)).raw, `\x1b${ch}`);
    assert.equal(usualKey(sent(ch, 6)).raw, `\x1b${ctrl}`);
    assert.equal(usualKey(sent(ch, 3, ch.toUpperCase())).raw, `\x1b${ch.toUpperCase()}`);
    assert.equal(usualKey(sent(ch, 5, ch.toUpperCase())).raw, ctrl);
    assert.equal(usualKey(sent(ch, 4 + 64 + 128)).raw, ctrl); // With Caps Lock and Num Lock.
  }
  const cases = {
    '\x1b[27u': '\x1b', '\x1b[27;3u': '\x1b\x1b', '\x1b[13u': '\r', '\x1b[13;3u': '\x1b\r', '\x1b[13;65u': '\r',
    '\x1b[9;2u': '\x1b[Z', '\x1b[9;5u': '\t', '\x1b[127;3u': '\x1b\x7f', '\x1b[127;2u': '\x7f',
    '\x1b[32;5u': '\0', '\x1b[32;2u': ' ', '\x1b[32;3u': '\x1b ',
    '\x1b[47:63;4u': '\x1b?', '\x1b[45:95;6u': '\x1f', '\x1b[91;5u': '\x1b', '\x1b[92;5u': '\x1c', '\x1b[93;5u': '\x1d', '\x1b[47;5u': '\x1f',
    '\x1b[48;5u': '0', '\x1b[1089::99;5u': '\x03', // Ctrl+C on a Russian keyboard.
    '\x1b[57400;129u': '1', '\x1b[57414u': '\r', '\x1b[57419u': '\x1b[A', '\x1b[57417;5u': '\x1b[1;5D', '\x1b[57426u': '\x1b[3~',
    '\x1b[1;129A': '\x1b[A', '\x1b[1;133D': '\x1b[1;5D', '\x1b[1;65H': '\x1b[H', '\x1b[3;129~': '\x1b[3~', '\x1b[5;69~': '\x1b[5;5~',
    '\x1b[P': '\x1bOP', '\x1b[1;2P': '\x1b[1;2P', '\x1b[13~': '\x1bOR', '\x1b[13;5~': '\x1b[1;5R', '\x1b[15;5~': '\x1b[15;5~',
  };
  for (const [from, to] of Object.entries(cases)) assert.deepEqual(usualKey(from), { raw: to }, JSON.stringify(from));
});

test('usual keys are left as they are', () => {
  for (const raw of ['a', 'é', '漢', '\r', '\n', '\t', '\x7f', '\x02', '\x1ba', '\x1b\r', '\x1b[A', '\x1bOA', '\x1b[Z', '\x1b[1;5C', '\x1b[3~', '\x1b[15~',
    '\x1b[H', '\x1b[F', '\x1bOP', '\x1b[I', '\x1b[O', '\x1b[?5u', '\x1b[200~', '\x1b[1;9A']) assert.deepEqual(usualKey(raw), { raw }, JSON.stringify(raw));
});

test('keys programs never got are ignored', () => {
  // Cmd+K, Windows+C, Shift by itself, volume, a key being released, and nonsense.
  for (const raw of ['\x1b[107;9u', '\x1b[99;17u', '\x1b[57441;2u', '\x1b[57439u', '\x1b[97;1:3u', '\x1b[1;1:3A', '\x1b[0u', '\x1b[99999999u']) assert.equal(usualKey(raw), null, JSON.stringify(raw));
});

test('Ctrl+Enter and Shift+Enter are new lines, and Enter anywhere else', () => {
  for (const raw of ['\x1b[13;5u', '\x1b[13;2u', '\x1b[13;6u', '\x1b[27;2;13~', '\x1b[57414;5u', '\x1b[13;69u']) {
    const tokens = [];
    const parser = new InputParser((token) => tokens.push(token));
    parser.push(raw.slice(0, 4));
    parser.push(`${raw.slice(4)}x`);
    assert.deepEqual(tokens, [{ type: 'key', raw: '\r', newline: true }, { type: 'key', raw: 'x' }]);
    assert.equal(keyName(tokens[0].raw), 'enter');
  }
  for (const agent of agents) assert.ok(agent.newline);
});
