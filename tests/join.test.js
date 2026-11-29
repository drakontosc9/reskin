// Components split into several files become one. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const s = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8').replace(/\r\n/g, '\n');
const part = (from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i); assert.ok(i >= 0 && j > i, `can't find ${from}`); return s.slice(i, j); };
const ctx = vm.createContext({});
vm.runInContext(part('function splitBundle(', '/* ---- the libraries') + part('function mergePastedFiles(', '\n}\n\n') + '\n}\n' +
  part('// The other files a component', 'function detectKind(') + ';globalThis.x = { mergePastedFiles, splitPasted, joinFiles, missingFiles, groupCodeFiles };', ctx);
const { mergePastedFiles, splitPasted, joinFiles, missingFiles, groupCodeFiles } = ctx.x;

const FILES = [
  { name: 'sidebar-rail.tsx', code: `'use client';\nimport * as React from 'react';\nimport { Sidebar } from '@/components/sidebar';\nimport { useFocusTrap } from '@/hooks/use-focus-trap';\nconst EASE = [0.2, 1];\nexport function SidebarRail() { const ref = useFocusTrap(true); return <Sidebar ref={ref} ease={EASE} />; }\nexport default SidebarRail;` },
  { name: 'sidebar.tsx', code: `import * as React from 'react';\nimport { useControlledState } from './use-controlled-state';\nconst EASE = 'linear';\ntype Props = { ease?: unknown };\nexport const Sidebar = React.forwardRef((props: Props, ref) => { const [open] = useControlledState(false); return <aside data-e={EASE} style={{ transition: EASE }}>{String(open)}</aside>; });` },
  { name: 'use-controlled-state.ts', code: `import { useState } from 'react';\ntype Props = { value: boolean };\nexport function useControlledState(v: boolean) { const p: Props = { value: v }; return useState(p.value); }` },
  { name: 'use-focus-trap.ts', code: `import { useRef } from 'react';\nexport function useFocusTrap(on: boolean) { return useRef(on ? null : null); }` },
];
const count = (text, re) => (text.match(re) || []).length;

test('a component, its parts and its hooks become one module, whatever order they come in', () => {
  for (const list of [FILES, [...FILES].reverse()]) {
    const out = joinFiles(list);
    assert.equal(missingFiles(out).length, 0);
    assert.ok(!/from ['"](@\/|\.\/)/.test(out));
    assert.equal(count(out, /export default/g), 1); assert.match(out, /export default SidebarRail/);
    assert.ok(out.indexOf('function useControlledState') < out.indexOf('const Sidebar ='), 'what a file needs comes first');
    assert.ok(out.indexOf('const Sidebar =') < out.indexOf('function SidebarRail'));
    assert.equal(count(out, /import \* as React from 'react'/g), 1);
  }
});

test('the same name used for different things in two files doesn’t clash', () => {
  const out = joinFiles(FILES), tops = [...out.matchAll(/^(?:export )?(?:const|function|type) (\w+)/gm)].map(m => m[1]);
  assert.equal(new Set(tops).size, tops.length, tops.join());
  assert.match(out, /ease=\{EASE\}/, 'the shown file keeps its name');
  assert.match(out, /data-e=\{EASE_2\} style=\{\{ transition: EASE_2 \}\}/);
});

test('renaming leaves properties, keys, attributes and text alone, and follows imports', () => {
  const out = joinFiles([
    { name: 'app.tsx', code: `import { size as s2 } from './b';\nconst size = 1;\nexport default function App() { return <p title="size" data-x={size}>{s2}</p>; }` },
    { name: 'b.ts', code: `export const size = 2;\nexport const o = { size: 3, n: [...[size]], t: true ? size : 0 }; export const z = o.size;` }]);
  assert.match(out, /title="size" data-x=\{size\}>\{size_2\}/);
  assert.match(out, /\{ size: 3, n: \[\.\.\.\[size_2\]\], t: true \? size_2 : 0 \}/);
  assert.match(out, /o\.size;/);
});

test('files pasted without names join by what they define', () => {
  const out = mergePastedFiles(FILES.map((f, i) => `// --- file ${i + 1} ---\n${f.code}`).join('\n\n'));
  assert.equal(missingFiles(out).length, 0); assert.match(out, /export default SidebarRail/);
});

test('missing files are named, and can be joined later', () => {
  const some = joinFiles(FILES.slice(0, 2));
  assert.deepEqual([...missingFiles(some)].sort(), ['use-controlled-state', 'use-focus-trap']);
  assert.equal(missingFiles(joinFiles([...splitPasted(some), ...FILES.slice(2)])).length, 0);
  assert.equal(missingFiles(`import { cn } from '@/lib/utils';\nimport { Button } from '@/components/ui/button';\nimport type { A } from './types';`).length, 0);
});

test('uploads: files that use each other are one component, others stay apart, helpers alone aren’t components', () => {
  const g = groupCodeFiles([...FILES, { name: 'card.tsx', code: 'export default function Card() { return <div/>; }' }, { name: 'page.html', code: '<p>Hi</p>' }, { name: 'use-x.ts', code: 'export const useX = () => 1;' }]);
  assert.deepEqual([...g.items].map(x => x.name).sort(), ['card', 'page', 'sidebar-rail']);
  assert.deepEqual([...g.helpers].map(x => x.name), ['use-x.ts']);
  const one = groupCodeFiles([FILES[3]]); assert.equal(one.items.length, 0); assert.equal(one.helpers.length, 1);
});

test('one file stays exactly as it is, and styles come along', () => {
  const one = 'export default function A() { return <b/>; }';
  assert.equal(mergePastedFiles(one), one);
  const g = groupCodeFiles([{ name: 'a.tsx', code: one }, { name: 'a.css', code: '.a{color:red}' }]);
  assert.match(g.items[0].code, /\/\* ---- a\.css ---- \*\/\n\.a\{color:red\}/);
});
