import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { agents, findAgent } from '../../src/agents/index.js';
import { nameFrom } from '../../src/agents/shared/names.js';
import { Talk } from '../../src/agents/shared/talk.js';
import { tempDir } from '../helpers/temp.js';

const id = '11111111-aaaa-bbbb-cccc-1234567890ab';
const line = (o) => `${JSON.stringify(o)}\n`;

test('names are the telling words of the first prompts', () => {
  const cases = {
    'Can you please fix the login form? It fails': /^Login form fails$/,
    'Im trying to open my 2nd PC GPU\'s fan to fix it': /GPU fan/,
    'puedes revisar el archivo de configuracion de Tailscale por favor': /configuracion Tailscale/i,
    '/plan look at https://example.com/secret and src/app.js': /^app\.js$/,
    'use key sk-abcdefghijklmnopqrstuvwxyz0123456789 for the server': /^[^-]*$/,
    'hi': /^$/, '': /^$/, '1 2 3': /^$/, '```\ncode\n```': /^$/,
    'a\x1b[31m red\x07 thing parser': /^[^\x1b\x07]*parser$/i,
  };
  for (const [prompt, want] of Object.entries(cases)) assert.match(nameFrom([prompt]), want, prompt);
  assert.equal(nameFrom([]), '');
  const three = ['fix the parser', 'now the lexer', 'and the parser tests'];
  assert.equal(nameFrom(three), nameFrom([...three, 'something about penguins penguins penguins']));
  for (const n of [1e3, 1e5]) assert.ok(nameFrom(['palabra '.repeat(n), 'x'.repeat(n)]).length <= 36);
});

test('a Claude conversation is read as it grows', () => {
  const home = process.env.CLAUDE_CONFIG_DIR = tempDir();
  const file = path.join(home, 'projects', '-p', `${id}.jsonl`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const user = (content, more) => line({ type: 'user', timestamp: '2026-01-02T03:04:05Z', message: { content }, ...more });
  const says = (...content) => line({ type: 'assistant', message: { content } });
  const session = { agent: findAgent('claude'), conversation: id, cwd: '/p' };
  const talk = new Talk();
  talk.refresh(session);
  assert.deepEqual(talk.prompts, []);
  fs.writeFileSync(file, says({ type: 'text', text: 'early' }) + user('one') + says({ type: 'thinking', thinking: 'no' }, { type: 'text', text: 'first' })
    + user([{ type: 'tool_result', content: 'no' }]) + user('<command-name>') + user('meta', { isMeta: true }) + user('note', { origin: { kind: 'peer' } })
    + user('summary', { isCompactSummary: true }) + line({ type: 'assistant', isSidechain: true, message: { content: 'no' } }) + says({ type: 'text', text: 'second' })
    + '{"type":"user" damaged\n' + line({ type: 'user', message: null }) + '{"type":"user","mess');
  assert.equal(talk.refresh(session), true);
  assert.deepEqual(talk.prompts, [{ text: 'one', time: Date.parse('2026-01-02T03:04:05Z'), answer: 'first\n\nsecond' }]);
  assert.equal(talk.refresh(session), false);
  fs.appendFileSync(file, `age":{"content":"é two"}}\n${line({ type: 'custom-title', customTitle: 'Mine\x1b' })}${line({ type: 'ai-title', aiTitle: 'Its own' })}`);
  talk.refresh(session);
  assert.deepEqual([talk.prompts.length, talk.prompts[1].text, talk.title], [2, 'é two', 'Mine']);
  // A damaged end is read again once it's complete, and nothing before it twice.
  fs.appendFileSync(file, Buffer.alloc(5000, 0xff));
  assert.equal(talk.refresh(session), false);
  fs.appendFileSync(file, `\n${user('three')}`);
  talk.refresh(session);
  assert.deepEqual(talk.prompts.map((p) => p.text), ['one', 'é two', 'three']);
  assert.equal(new Talk().refresh({ ...session, cwd: `/${'x'.repeat(400)}` }), true); // A name too long for a folder.
  fs.writeFileSync(file, user('again'));
  talk.refresh(session);
  assert.deepEqual([talk.prompts.map((p) => p.text), talk.title], [['again'], '']);
  talk.refresh({ ...session, conversation: null });
  assert.deepEqual(talk.prompts, []);
});

test('Copilot and Antigravity conversations', (t) => {
  const home = tempDir();
  t.mock.method(os, 'homedir', () => home);
  process.env.COPILOT_HOME = path.join(home, 'copilot');
  const folder = path.join(home, 'copilot', 'session-state', id);
  fs.mkdirSync(folder, { recursive: true });
  const says = (content, chunkIndex) => line({ type: 'assistant.message', data: { content, chunkIndex } });
  fs.writeFileSync(path.join(folder, 'events.jsonl'), line({ type: 'user.message', data: { content: 'hello' } }) + says('', 0) + says('a ', 0) + says(' ', 1) + says('b', 2) + says('c'));
  fs.writeFileSync(path.join(folder, 'workspace.yaml'), 'name: A name\n');
  const talk = new Talk();
  talk.refresh({ agent: findAgent('copilot'), conversation: id, cwd: '/p' });
  assert.deepEqual([talk.title, talk.prompts], ['A name', [{ text: 'hello', time: 0, answer: 'a  b\n\nc' }]]);

  const agy = path.join(home, '.gemini', 'antigravity-cli');
  fs.mkdirSync(agy, { recursive: true });
  const other = id.replaceAll('1', '2');
  const said = (conversationId, display, timestamp, type) => line({ conversationId, display, timestamp, workspace: '/p', type });
  fs.writeFileSync(path.join(agy, 'history.jsonl'), said(id, 'one', 1) + said(id, '/x', 2, 'slash_command') + said(other, 'two', 3));
  const session = { agent: findAgent('agy'), conversation: id, cwd: '/p', since: 0 };
  talk.refresh(session);
  assert.deepEqual([talk.prompts.map((p) => p.text), talk.hasAnswers], [['two'], false]);
  talk.refresh({ ...session, exact: true });
  assert.deepEqual(talk.prompts.map((p) => p.text), ['one']);
});

test('every tool has a short name', () => {
  for (const a of agents) assert.ok(a.short.length <= 11);
});
