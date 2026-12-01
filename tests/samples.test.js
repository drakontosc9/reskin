// Sample settings for components that need a list, and imports that say the same thing twice. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const shell = read('shell.js'), engine = read('engine.js');
const cut = (src, from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, `can't find ${from}`); return src.slice(a, b); };
const ctx = vm.createContext({ state: { model: null }, placeholderImage: () => 'pic' });
vm.runInContext(cut(engine, 'function splitBundle(', '/* ----') + cut(engine, 'function splitPasted(', '// mount (optional)') + cut(shell, 'const SKIP_PROPS', '// a picture from the user') + ';globalThis.x = { parseProps, mountFor, joinFiles };', ctx);
const { mountFor, joinFiles } = ctx.x, props = code => JSON.parse(JSON.stringify((mountFor({ kind: 'tsx', name: 'T', code }) || {}).props || {}));

test('a list typed in place gets items, not words', () => {
  const p = props('export function Tabs({ items }: { items: { label: string; content: string }[] }) { return items.map(i => i.label); }');
  assert.ok(Array.isArray(p.items) && p.items.length > 1);
  assert.equal(typeof p.items[0].label, 'string');
  assert.ok(p.items[0].content);
});

test('a list of words that’s optional is still filled when it’s all there is to show', () => {
  const p = props('export function People({ names, size = 3 }: { names?: string[]; size?: number }) { return names.map(n => n); }');
  assert.ok(Array.isArray(p.names) && p.names.every(n => typeof n === 'string'));
});

test('a table’s rows have a value for each of its columns', () => {
  const p = props('export function Table({ columns, data }: { columns: { key: string; label: string }[]; data: Record<string, React.ReactNode>[] }) { return null; }');
  assert.deepEqual(Object.keys(p.data[0]), p.columns.map(c => c.key));
});

test('an input isn’t given words inside it; a button is', () => {
  assert.ok(!('children' in props('export function Input({ type, ...props }: { type?: string }) { return <input type={type} {...props} />; }')));
  assert.ok('children' in props('export function Btn({ ...props }) { return <button {...props} />; }'));
});

test('the same import for types and for real is kept once', () => {
  const out = joinFiles([{ name: 'a.tsx', code: 'import type * as React from "react";\nimport type { VariantProps } from "cva";\nexport function A() { return <i />; }' },
    { name: 'b.tsx', code: 'import * as React from "react";\nimport { cva, type VariantProps } from "cva";\nimport { A } from "./a";\nexport default function B() { return <A />; }' },
    { name: 'c.tsx', code: 'import React from "react";\nimport { B } from "./b";\nexport const C = 1;' }]);
  const react = out.split('\n').filter(l => /^import .*\bReact\b.*from/.test(l));
  assert.equal(react.length, 1, react.join(' / '));
  assert.equal(out.match(/VariantProps/g).length, 1);
});

test('two packages with the same name: one of them is imported', () => {
  const out = joinFiles([{ name: 'a.tsx', code: 'import { cn } from "cn";\nexport function A() { return <i className={cn("a")} />; }' },
    { name: 'b.tsx', code: 'import { cn } from "clsx";\nimport { A } from "./a";\nexport default function B() { return <A className={cn("b")} />; }' }]);
  assert.equal(out.split('\n').filter(l => /^import .*\bcn\b/.test(l)).length, 1);
});
