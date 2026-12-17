// Page media: which addresses an edit covers, which files can be models, and which saved edits are kept. Run: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'motion.js'), 'utf8').replace(/\r\n/g, '\n');
const i = src.indexOf('const MEDIA_MAX_MODEL'), j = src.indexOf('  // Runs in the page, first thing in <head>');
assert.ok(i > 0 && j > i, "can't find the page media helpers in motion.js");
const ctx = vm.createContext({ TextDecoder, DataView, Uint8Array, JSON, Object });
vm.runInContext(src.slice(i, j) + ';globalThis.x={mediaName,mediaMatch,mediaPrefix,similarMedia,cleanMediaEdit,mediaTurns,checkModel,usesModels}', ctx);
const { mediaName, mediaMatch, mediaPrefix, similarMedia, cleanMediaEdit, mediaTurns, checkModel, usesModels } = ctx.x;
const bytes = s => new TextEncoder().encode(s);

test('a picture is named by its file', () => {
  assert.equal(mediaName('https://site.com/api/bao/panda-look-left.jpg?v=3#x'), 'panda-look-left.jpg');
  assert.equal(mediaName('img/My%20Photo.png'), 'My Photo.png');
});

test('web addresses match on host and path, not on the query', () => {
  const a = 'https://www.vividsites.app/api/preview/bao/panda.jpg';
  assert.ok(mediaMatch(a, a + '?t=12'));
  assert.ok(!mediaMatch(a, 'https://other.site/api/preview/bao/panda.jpg'));
  assert.ok(!mediaMatch(a, 'https://www.vividsites.app/api/preview/bao/panda-yay.jpg'));
});

test('a relative address matches the saved copy of the same path', () => {
  const full = 'https://www.vividsites.app/api/preview/bao/panda.jpg';
  assert.ok(mediaMatch('panda.jpg', full) && mediaMatch(full, 'panda.jpg') && mediaMatch('./panda.jpg', full));
  assert.ok(mediaMatch('file:///home/me/Downloads/assets/photos/hero.webp', 'assets/photos/hero.webp'));
  assert.ok(!mediaMatch('file:///home/me/xpanda.jpg', 'panda.jpg'), 'only whole path pieces');
});

test('data and blob addresses never match', () => {
  assert.ok(!mediaMatch('data:image/png;base64,AAAA', 'data:image/png;base64,AAAA'));
  assert.ok(!mediaMatch('blob:null/1234', 'blob:null/1234'));
  assert.ok(!mediaMatch('', ''));
});

test('files that share a name start are one set', () => {
  const list = ['panda.jpg', 'panda-look-left.jpg', 'panda-walk.mp4', 'Panda_2.png', 'logo.png'].map(name => ({ name }));
  assert.equal(mediaPrefix('panda-look-left.jpg'), 'panda');
  assert.equal(mediaPrefix('slide12.webp'), 'slide');
  assert.deepEqual(similarMedia(list, list[0]).map(x => x.name), ['panda.jpg', 'panda-look-left.jpg', 'panda-walk.mp4', 'Panda_2.png']);
  assert.deepEqual(similarMedia(list, list[4]).map(x => x.name), ['logo.png']);
  assert.deepEqual(similarMedia([{ name: 'a.png' }], { name: 'a.png' }).length, 1, 'a one-letter start is not a set');
});

test('each picture in an action gets its own pose', () => {
  assert.equal(mediaTurns({ angle: 90 }, 0), 0.25);
  assert.notEqual(mediaTurns({ angle: 0 }, 1), mediaTurns({ angle: 0 }, 2));
});

test('only well-formed saved edits are kept', () => {
  const models = { m1: { ext: 'obj', data: 'dg==' } };
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  assert.deepEqual(cleanMediaEdit({ media: 'a/b.jpg', image: png }, models), { media: ['a/b.jpg'], sizes: [[0, 0]], image: png });
  const m = cleanMediaEdit({ media: ['a.jpg', 'b.jpg'], sizes: [[10, 20]], model: 'm1', ext: 'glb', color: 'red', backdrop: '#102030', angle: 15, prefix: 'abc' }, models);
  assert.deepEqual(m, { media: ['a.jpg', 'b.jpg'], sizes: [[10, 20], [0, 0]], prefix: 'abc', model: 'm1', ext: 'obj', color: '#c8c8c8', backdrop: '#102030', angle: 15 });
  for (const bad of [null, 'x', {}, { media: [] }, { media: ['a.jpg'] }, { media: ['a.jpg'], image: 'javascript:alert(1)' },
    { media: ['data:image/png;base64,AA'], image: png }, { media: ['a.jpg'], model: 'missing' }, { media: ['a.jpg'], model: '__proto__' }])
    assert.equal(cleanMediaEdit(bad, models), null, JSON.stringify(bad));
  assert.ok(usesModels({ edits: [{ media: ['a'], model: 'm1' }] }) && !usesModels({ edits: [{ image: png }] }));
});

function glb(json, total) {
  const j = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4, ' '));
  const out = Buffer.alloc(20 + j.length);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total ?? out.length, 8);
  out.writeUInt32LE(j.length, 12); out.writeUInt32LE(0x4e4f534a, 16); j.copy(out, 20);
  return new Uint8Array(out);
}
test('models: OBJ needs vertices, GLB must be self-contained, 5 MB at most', () => {
  assert.equal(checkModel(bytes('# x\nv 0 0 0\nv 1 0 0\nf 1 2 1\n'), 'obj'), '');
  assert.match(checkModel(bytes('# nothing\n'), 'obj'), /no vertices/);
  assert.equal(checkModel(glb({ asset: { version: '2.0' }, buffers: [{ byteLength: 4, uri: 'data:application/octet-stream;base64,AAAAAA==' }] }), 'glb'), '');
  assert.equal(checkModel(glb({ asset: { version: '2.0' }, buffers: [{ byteLength: 4 }] }), 'glb'), '');
  assert.match(checkModel(glb({ buffers: [{ uri: 'scene.bin' }] }), 'glb'), /self-contained/);
  assert.match(checkModel(glb({ images: [{ uri: 'https://x.test/t.png' }] }), 'glb'), /self-contained/);
  assert.match(checkModel(bytes('glTF but not really, long enough to pass'), 'glb'), /not a binary GLB/);
  assert.match(checkModel(glb({}, 999999), 'glb'), /not a binary GLB/, 'a GLB that claims more bytes than it has');
  assert.match(checkModel(new Uint8Array(0), 'obj'), /empty/);
  assert.match(checkModel(new Uint8Array(5 * 1024 * 1024 + 1), 'obj'), /5 MB/);
  assert.match(checkModel(bytes('v 1 1 1'), 'fbx'), /GLB or OBJ/);
});
