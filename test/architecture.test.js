import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/*
 * Keeps the code in order. AGENTS.md explains the folders. When something here fails, move the
 * code to the folder it belongs to; change a rule only if the design itself is meant to change.
 */

// What each folder may import, besides itself.
const MAY_USE = {
  app: ['ui', 'agents', 'terminal', 'system'],
  ui: ['agents', 'system'],
  agents: ['system'],
  terminal: ['system'],
  system: [],
};
// Reading keys is all the screen needs from the terminal. It never opens sessions.
const KEYS = ['src/terminal/input.js', 'src/terminal/editing-keys.js'];
const MAX_LINES = 600;

// kittmux has no network, no sockets and nothing in the background. That's its point.
const NODE = ['child_process', 'crypto', 'events', 'fs', 'module', 'os', 'path', 'sqlite', 'url'];
const STARTS_PROGRAMS = ['bin/kittmux.js', 'src/app/update.js', 'src/agents/shared/usage.js', 'src/system/alert.js'];
const PACKAGES = ['@xterm/addon-unicode11', '@xterm/headless', 'node-pty'];
const NETWORK = /\b(?:fetch|WebSocket|EventSource|getBuiltinModule)\s*\(/;
// Where the AI tools keep their logins. kittmux never reads them, so their names never appear in its code.
const LOGINS = /credentials\.json|\bauth\.json|oauth_creds|google_accounts|apps\.json|hosts\.json|\.netrc|keychain|-password\b|secret-tool|cmdkey|\bauth['"`\s,]+token\b|\.key['"`]/i;
const LOGIN_VARIABLES = /[A-Z]_(?:API_KEY|TOKEN)\b/; // Not input_token and the like, which Usage reads.

const folderOf = (file) => file.split('/')[1];
const toolOf = (file) => /^src\/agents\/([^/]+)\//.exec(file)?.[1];

// Lines that are only a comment, and comments after code. A line with code after a comment stays whole.
const withoutComments = (text) => text.replace(/^\s*(?:\/\/.*|\/?\*(?:(?!\*\/).)*(?:\*\/\s*)?)$|(?<=[\s;{}])\/\/ .*$/gm, '');

/** What a file imports, as [name, ...], also with import() and require(). A name that isn't a plain string is null. */
function importsOf(code) {
  const always = [...code.matchAll(/(?:^|;|\*\/)\s*(?:import|export)\b[^;'"`(]*(['"])([^'"\n]+)\1/gm)]
    .filter(([all]) => /\bfrom\s*['"]|\bimport\s*['"]/.test(all)).map(([, , name]) => name);
  const loaded = [...code.matchAll(/(?<![.\w$])(?:import|require)\s*\(\s*([^)]*?)\s*\)/g)]
    .map(([, name]) => /^(['"`])([^'"`$]+)\1$/.exec(name)?.[2] ?? null);
  return [...always, ...loaded];
}

/** Everything wrong with the code, given as { path: text }. */
function problems(files) {
  const found = [];
  const graph = {};
  for (const [file, text] of Object.entries(files)) {
    const say = (what) => found.push(`${file} ${what}`);
    const folder = folderOf(file);
    if (file.startsWith('src/')) {
      if (file !== 'src/main.js' && !MAY_USE[folder]) say(`isn't in one of src's folders: ${Object.keys(MAY_USE).join(', ')}`);
      const lines = text.split('\n').length - 1;
      if (lines > MAX_LINES) say(`has ${lines} lines, and the most is ${MAX_LINES}. Split it by what each part is responsible for`);
    }
    const code = withoutComments(text);
    if (NETWORK.test(code)) say('uses the network, which kittmux never does');
    if (LOGINS.test(code) || LOGIN_VARIABLES.test(code)) say('names where an AI tool keeps its login, which kittmux never reads');
    graph[file] = [];
    for (const name of importsOf(code)) {
      if (!name) {
        say('loads something whose name isn\'t written there, so it can\'t be checked');
        continue;
      }
      if (!name.startsWith('.')) {
        const module = name.startsWith('node:') ? name.slice(5) : null;
        if (module ? !NODE.includes(module) : !PACKAGES.includes(name)) say(`uses ${name}, which isn't allowed`);
        else if (module === 'child_process' && !STARTS_PROGRAMS.includes(file)) say('starts programs, which only a few files do');
        else if (!module && folder !== 'terminal') say(`uses ${name}, which only src/terminal does`);
        continue;
      }
      const target = path.posix.join(path.posix.dirname(file), name);
      if (!files[target] && files[target] !== '') say(`imports ${target}, which doesn't exist`);
      graph[file].push(target);
      const other = folderOf(target);
      if (MAY_USE[folder] && target.startsWith('src/') && other !== folder && !MAY_USE[folder].includes(other) && !(folder === 'ui' && KEYS.includes(target))) {
        say(`imports ${target}, but src/${folder} may only use ${MAY_USE[folder].map((f) => `src/${f}`).join(', ') || 'itself'}`);
      }
      const [from, to] = [toolOf(file), toolOf(target)];
      if (from && other === 'agents' && from !== to && to !== 'shared') say(`imports ${target}. Put what several tools need in src/agents/shared`);
    }
  }
  const state = {};
  const visit = (file, trail) => {
    if (state[file] === 'done') return;
    if (state[file]) {
      found.push(`${[...trail.slice(trail.indexOf(file)), file].join(' → ')} is a circle of imports`);
      return;
    }
    state[file] = 'open';
    for (const next of graph[file] ?? []) visit(next, [...trail, file]);
    state[file] = 'done';
  };
  Object.keys(graph).forEach((file) => visit(file, []));
  return found;
}

const root = path.join(import.meta.dirname, '..');

test('the code follows its architecture', () => {
  const files = {};
  for (const folder of ['bin', 'src']) {
    for (const name of fs.readdirSync(path.join(root, folder), { recursive: true })) {
      const file = path.join(folder, name);
      if (fs.statSync(path.join(root, file)).isFile()) files[file.replaceAll('\\', '/')] = fs.readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n');
    }
  }
  assert.ok(Object.keys(files).length > 30);
  assert.deepEqual(problems(files), []);
  const { dependencies, devDependencies } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(dependencies).sort(), PACKAGES, 'kittmux keeps to these packages');
  assert.equal(devDependencies, undefined);
});

test('each rule of the architecture finds what breaks it', () => {
  const good = {
    'bin/kittmux.js': 'import { spawn } from \'node:child_process\';\nawait import(\'../src/main.js\');',
    'src/main.js': 'import \'./app/app.js\';',
    'src/app/app.js': 'import {\n  a,\n} from \'../ui/a.js\';\n// import(x) in a comment\n',
    'src/ui/a.js': 'import \'../terminal/input.js\';\nimport \'../agents/index.js\';',
    'src/terminal/input.js': 'require(\'node-pty\');',
    'src/terminal/session.js': '',
    'src/agents/index.js': 'import \'./claude/index.js\';',
    'src/agents/claude/index.js': 'import \'../shared/a.js\';',
    'src/agents/codex/index.js': '',
    'src/agents/shared/a.js': 'import \'../../system/a.js\';',
    'src/system/a.js': 'import fs from \'node:fs\';',
  };
  assert.deepEqual(problems(good), []);
  const finds = (file, text, pattern) => {
    const found = problems({ ...good, [file]: text });
    assert.ok(found.some((p) => pattern.test(p)), `${pattern} in ${JSON.stringify(found)}`);
  };
  finds('src/loose.js', '', /isn't in one of/);
  finds('src/utils/a.js', '', /isn't in one of/);
  finds('src/ui/a.js', 'x\n'.repeat(601), /has 601 lines/);
  finds('src/system/a.js', 'export { x } from \'../ui/a.js\';', /may only use itself/);
  finds('src/ui/a.js', 'await import(\'../app/app.js\');', /src\/ui may only use/);
  finds('src/ui/a.js', 'import \'../terminal/session.js\';', /src\/ui may only use/);
  finds('src/agents/shared/a.js', 'import \'../../terminal/input.js\';', /src\/agents may only use/);
  finds('src/terminal/input.js', 'import \'../agents/index.js\';', /src\/terminal may only use/);
  finds('src/agents/claude/index.js', 'import \'../codex/index.js\';', /several tools/);
  finds('src/agents/shared/a.js', 'import \'../claude/index.js\';', /several tools/);
  finds('src/agents/codex/index.js', 'import \'../index.js\';', /several tools/);
  finds('src/system/a.js', 'import \'./a.js\';', /circle/);
  finds('src/ui/a.js', 'import \'./gone.js\';', /doesn't exist/);
  finds('src/ui/a.js', 'await import(name);', /can't be checked/);
  finds('src/ui/a.js', 'import { spawn } from \'node:child_process\';', /starts programs/);
  finds('src/ui/a.js', 'import \'node-pty\';', /only src\/terminal/);
  finds('src/system/a.js', 'import net from \'node:net\';', /node:net, which isn't allowed/);
  finds('src/system/a.js', 'import net from \'net\';', /uses net, which isn't allowed/);
  finds('src/system/a.js', 'await fetch(url);', /network/);
  for (const text of ['read(home, \'.claude\', \'.credentials.json\')', 'path.join(\'.codex\', \'auth.json\')', '\'oauth_creds.json\'',
    'run(\'security\', [\'find-generic-password\'])', '\'github-copilot/apps.json\'', 'file.endsWith(\'.key\')',
    '\'application_default_credentials.json\'', 'env.ANTHROPIC_API_KEY', 'env.GITHUB_TOKEN', '[\'auth\', \'token\']', '\'.netrc\'']) finds('src/agents/claude/index.js', text, /login/);
  // Code after a comment, on the same line.
  for (const text of ['/* a */ fetch(url);', ' * a */ fetch(url);']) finds('src/system/a.js', text, /network/);
  for (const text of ['/* a */ import \'node:http\';', '/* a */ import http from \'node:http\';']) finds('src/system/a.js', text, /node:http, which isn't allowed/);
  // However it's written.
  for (const text of ['import { x } from "../app/app.js";', 'import "../app/app.js"', 'const a = 1; import a from \'../app/app.js\';', 'export * from "../app/app.js";',
    'import{x}from"../app/app.js"', 'import {\n  x,\n} from "../app/app.js";', 'await import ("../app/app.js")', 'require (`../app/app.js`)', 'import(\n  \'../app/app.js\',\n)']) {
    finds('src/ui/a.js', text, /src\/ui may only use|can't be checked/);
  }
  const harmless = '// fetch() and import(x)\nconst a = "loaded from \'settings\'"; // not fetch()\nexport const b = \'x\';\nconst c = usage.input_token + usage.output_tokens;\n';
  assert.deepEqual(problems({ ...good, 'src/system/a.js': harmless }), []);
});
