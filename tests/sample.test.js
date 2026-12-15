// The pure helpers of sample-agent.js (colour, variations, clock, readout). Run: node --test
const test = require('node:test'), assert = require('node:assert');
const S = require('../sample-agent.js');

const maxDiff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const spread = rgb => Math.max(...rgb) - Math.min(...rgb);

test('parse reads #rgb and #rrggbb hex', () => {
  assert.deepEqual(S.parse('#f00'), { rgb: [255, 0, 0], a: 1 });
  assert.deepEqual(S.parse('#00ff80'), { rgb: [0, 255, 128], a: 1 });
});

test('parse reads #rrggbbaa and keeps its alpha', () => {
  const c = S.parse('#ff000080');
  assert.deepEqual(c.rgb, [255, 0, 0]);
  assert.ok(Math.abs(c.a - 128 / 255) < 1e-9);
});

test('parse reads rgb() and rgba() with commas', () => {
  assert.deepEqual(S.parse('rgb(10, 20, 30)'), { rgb: [10, 20, 30], a: 1 });
  assert.deepEqual(S.parse('rgba(255, 0, 0, 0.5)'), { rgb: [255, 0, 0], a: 0.5 });
});

test('parse reads rgb() with space and slash syntax', () => {
  assert.deepEqual(S.parse('rgb(10 20 30)'), { rgb: [10, 20, 30], a: 1 });
  assert.deepEqual(S.parse('rgb(255 0 0 / 50%)'), { rgb: [255, 0, 0], a: 0.5 });
  assert.deepEqual(S.parse('rgb(255 0 0 / 0.25)'), { rgb: [255, 0, 0], a: 0.25 });
});

test('parse reads hsl() as a colour', () => {
  assert.deepEqual(S.parse('hsl(120, 100%, 50%)').rgb, [0, 255, 0]);
  assert.deepEqual(S.parse('hsl(0 100% 50%)').rgb, [255, 0, 0]);
});

test('parse reads oklch() and a blue has its blue channel largest', () => {
  const c = S.parse('oklch(0.62 0.19 260)');
  assert.equal(c.a, 1);
  const [r, g, b] = c.rgb;
  assert.ok(b > r && b > g, `expected blue, got ${c.rgb}`);
});

test('parse reads named colours', () => {
  assert.deepEqual(S.parse('white'), { rgb: [255, 255, 255], a: 1 });
  assert.deepEqual(S.parse('black'), { rgb: [0, 0, 0], a: 1 });
});

test('parse returns null for junk', () => {
  assert.equal(S.parse('nope'), null);
  assert.equal(S.parse('#12'), null);
});

test('rewrite with no recipe leaves colours the same in meaning', () => {
  assert.equal(S.rewrite('#ff0000', null), '#ff0000');
  assert.equal(S.rewrite('rgba(255, 0, 0, 0.5)', null), 'rgba(255, 0, 0, 0.5)');
  assert.equal(S.rewrite('linear-gradient(#ff0000, #0000ff)', null), 'linear-gradient(#ff0000, #0000ff)');
});

test('rewrite with a hue turn changes the hex colours inside a gradient and keeps its shape', () => {
  const out = S.rewrite('linear-gradient(#ff0000, #0000ff)', { hue: 180 });
  assert.ok(out.includes('linear-gradient('), out);
  assert.ok(out.includes(', '), out);
  assert.notEqual(out, 'linear-gradient(#ff0000, #0000ff)');
  assert.match(out, /^linear-gradient\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/);
});

test('rewrite keeps the alpha of an rgba colour', () => {
  const out = S.rewrite('rgba(255, 0, 0, 0.5)', { hue: 180 });
  assert.ok(out.includes('rgba('), out);
  assert.ok(out.includes(', 0.5)'), out);
});

test('rewrite leaves var() and non-colour text alone', () => {
  assert.equal(S.rewrite('var(--x)', { hue: 180, flip: true }), 'var(--x)');
  assert.equal(S.rewrite('12px solid', { hue: 180 }), '12px solid');
});

test('mapColor flip turns near-black light', () => {
  const out = S.mapColor([10, 10, 10], { flip: true });
  assert.ok(out.every(v => v >= 190), `expected light, got ${out}`);   // near-white on purpose, not pure white
});

test('mapColor flip turns white dark', () => {
  const out = S.mapColor([255, 255, 255], { flip: true });
  assert.ok(out.every(v => v < 60), `expected dark, got ${out}`);
});

test('mapColor keeps greys grey when the recipe only turns hue', () => {
  for (const g of [[128, 128, 128], [40, 40, 40], [200, 200, 200]]) {
    const out = S.mapColor(g, { hue: 90 });
    assert.ok(spread(out) <= 3, `grey ${g} came out ${out}`);
  }
});

test('mapColor with sat 0 turns a red grey-ish', () => {
  const out = S.mapColor([255, 0, 0], { sat: 0 });
  assert.ok(spread(out) < 12, `expected grey, got ${out}`);
});

test('rgbToOklch and oklchToRgb round-trip colours within 2 per channel', () => {
  for (const rgb of [[255, 0, 0], [0, 128, 255], [200, 50, 100], [12, 200, 90], [128, 128, 128], [255, 255, 255]]) {
    const back = S.oklchToRgb(S.rgbToOklch(rgb));
    assert.ok(maxDiff(back, rgb) <= 2, `${rgb} came back as ${back}`);
  }
});

test('dominantHue is null for an all-grey palette', () => {
  const pal = [{ rgb: [128, 128, 128], w: 1 }, { rgb: [30, 30, 30], w: 0.5 }, { rgb: [240, 240, 240], w: 0.2 }];
  assert.equal(S.dominantHue(pal), null);
});

test('dominantHue of an orange palette is between 30 and 90 degrees', () => {
  const h = S.dominantHue([{ rgb: [255, 120, 0], w: 1 }]);
  assert.ok(h >= 30 && h <= 90, `hue was ${h}`);
});

test('variations starts with the original and has 7 entries with unique ids', () => {
  const v = S.variations({ pal: [{ rgb: [250, 250, 250], w: 1, role: 'bg' }, { rgb: [255, 80, 0], w: 0.3, role: 'text' }] });
  assert.equal(v[0].id, 'original');
  assert.equal(v[0].recipe, undefined);
  assert.equal(v.length, 7);
  assert.equal(new Set(v.map(x => x.id)).size, v.length);
});

test('variations names the flip Daylight for a dark palette and Night for a light one', () => {
  const dark = S.variations({ pal: [{ rgb: [10, 10, 10], w: 1, role: 'bg' }] });
  const light = S.variations({ pal: [{ rgb: [250, 250, 250], w: 1, role: 'bg' }] });
  assert.equal(dark.find(x => x.id === 'flip').name, 'Daylight');
  assert.equal(light.find(x => x.id === 'flip').name, 'Night');
});

test('variations gives every non-original entry a recipe', () => {
  const v = S.variations({ pal: [{ rgb: [10, 10, 10], w: 1, role: 'bg' }, { rgb: [255, 80, 0], w: 0.4, role: 'text' }] });
  for (const x of v.slice(1)) assert.ok(x.recipe, `${x.id} has no recipe`);
});

test('makeClock runs at real speed until it is set, then advances at the set speed', () => {
  let now = 1000;
  const clock = S.makeClock(() => now);
  assert.equal(clock.speed, 1);
  now = 1500;
  assert.equal(clock.t(), 1500);
  clock.set(2);
  now = 1600;
  // from the change at 1500 (virtual 1500), 100 real ms at speed 2 is 200 virtual ms
  assert.equal(clock.t(), 1700);
  assert.equal(clock.speed, 2);
});

test('makeClock is continuous at the moment the speed changes', () => {
  let now = 0;
  const clock = S.makeClock(() => now);
  now = 400;
  const before = clock.t();
  clock.set(3);
  const after = clock.t();
  assert.equal(after, before);
  now = 500;
  assert.equal(clock.t(), before + 100 * 3);
});

test('describe returns a fallback row when nothing moves', () => {
  const m = { libs: {}, css: { animations: [], transitions: 0, hoverMoves: 0, scrollTimeline: 0 }, webgl: [], observers: 0 };
  const rows = S.describe(m);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].k, 'Motion');
  assert.match(rows[0].v, /Nothing moving/);
});

test('describe has a GSAP row when GSAP is present', () => {
  const m = { libs: {}, gsap: { version: '3.12', tweens: 4, props: ['y', 'opacity'], eases: ['power2.out'] },
    css: { animations: [], transitions: 0, hoverMoves: 0, scrollTimeline: 0 }, webgl: [], observers: 0 };
  const row = S.describe(m).find(r => r.k.startsWith('GSAP'));
  assert.ok(row, 'no GSAP row');
  assert.ok(row.v.includes('4 tweens'), row.v);
  assert.ok(row.v.includes('y, opacity'), row.v);
});

test('describe says how many canvases use WebGL', () => {
  const m = { libs: {}, css: { animations: [], transitions: 0, hoverMoves: 0, scrollTimeline: 0 }, webgl: [{}, {}], observers: 0 };
  const row = S.describe(m).find(r => r.k === 'WebGL');
  assert.ok(row, 'no WebGL row');
  assert.ok(row.v.includes('2 canvases'), row.v);
});

test('rewrite leaves image names, var() names, animation names and url(#id) alone', () => {
  const out = S.rewrite('url(images/white-bg.png) var(--gold, white) gold-shimmer 1s url(#abc) #fff', { flip: true });
  assert.ok(out.startsWith('url(images/white-bg.png) var(--gold, #'), out);
  assert.ok(out.includes(' gold-shimmer 1s url(#abc) #'), out);
  assert.ok(!/#fff\b/.test(out), 'the real colours still change');
});

test('a long run of digits after rgb( is read quickly', () => {
  const t = Date.now(); S.rewrite('rgb(1' + '1'.repeat(50000) + ' x', { hue: 10 });
  assert.ok(Date.now() - t < 500);
});

test('your own colour picks win over the look, for that colour and ones very close to it', () => {
  const r = { hue: 120, swap: [[[0, 0, 0], [255, 34, 0]]] };
  assert.deepEqual(S.mapColor([0, 0, 0], r), [255, 34, 0]);
  assert.deepEqual(S.mapColor([5, 5, 5], r), [255, 34, 0]);
  assert.notDeepEqual(S.mapColor([200, 30, 30], r), [255, 34, 0], 'other colours still follow the look');
  assert.deepEqual(S.mapColor([200, 30, 30], { swap: [[[0, 0, 0], [1, 2, 3]]] }), [200, 30, 30], 'picks alone change nothing else');
});
