// Install commands pasted as a component. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').replace(/\r\n/g, '\n'), at = src.indexOf('function parseInstall(');
const ctx = vm.createContext({});
vm.runInContext(src.slice(at, src.indexOf('\n}\n', at) + 3) + 'globalThis.parse = parseInstall;', ctx);
const parse = t => JSON.parse(JSON.stringify(ctx.parse(t)));

test('registry commands from every package manager', () => {
  for (const run of ['npx shadcn@latest add', 'pnpm dlx shadcn@latest add', 'bunx --bun shadcn@latest add', 'yarn dlx shadcn@latest add', '$ npx -y shadcn add'])
    assert.deepEqual(parse(`${run} @magicui/globe`).adds, ['@magicui/globe'], run);
  assert.deepEqual(parse('npx shadcn@latest add "https://21st.dev/r/a/b" -y').adds, ['https://21st.dev/r/a/b']);
  assert.deepEqual(parse('npx shadcn add button card --overwrite').adds, ['button', 'card']);
  assert.deepEqual(parse('npx jsrepo add https://x.dev/r/y').adds, ['https://x.dev/r/y']);
  assert.deepEqual(parse('npx jsrepo add y').adds, [], 'another tool’s names mean nothing here');
});

test('packages: flags, versions, scopes, several lines', () => {
  assert.deepEqual(parse('npm i -D react-colorful@5.6.1 @scope/pkg@^2').pkgs, ['react-colorful', '@scope/pkg']);
  assert.deepEqual(parse('npm install --registry https://evil.test a-b').pkgs, ['a-b']);
  assert.deepEqual(parse('pnpm add one \\\n  two && yarn add three').pkgs, ['one', 'two', 'three']);
  assert.deepEqual(parse('npm install ../../etc/passwd "a;b"').pkgs, []);
  assert.deepEqual(parse('npm install').pkgs, []);
});

test('code stays exactly as it was, without the commands', () => {
  const code = 'import A from "a";\nexport default () => a && b ? <A /> : null;\n// npm install is mentioned here';
  assert.deepEqual(parse(code), { adds: [], pkgs: [], rest: code });
  assert.equal(parse('npm install a\n' + code).rest, code);
  assert.equal(parse('```bash\nnpm install a\n```').rest.trim(), '');
});
