'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const RkMotion = require('../motionkit.js');

const { EASES, easeFn, easeCss, curvePath, PROPS, keyframes, cleanAnim } = RkMotion;

const sampleValues = (f, n = 1000) => {
  const out = [];
  for (let i = 0; i <= n; i++) out.push(f(i / n));
  return out;
};

// Independent reference: bisection-only solver for cubic-bezier, used to
// cross-check the Newton + bisection implementation.
function referenceBezier(x1, y1, x2, y2) {
  const bez = (s, a, b) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
  return (x) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (bez(mid, x1, x2) < x) lo = mid;
      else hi = mid;
    }
    return bez((lo + hi) / 2, y1, y2);
  };
}

test('EASES lists the eight presets in order with the expected names', () => {
  assert.deepEqual(EASES, [
    { id: 'smooth', name: 'Smooth' },
    { id: 'natural', name: 'Natural' },
    { id: 'slow-down', name: 'Slow down' },
    { id: 'accelerate', name: 'Accelerate' },
    { id: 'elastic', name: 'Elastic' },
    { id: 'bounce', name: 'Bounce' },
    { id: 'overshoot', name: 'Overshoot' },
    { id: 'linear', name: 'Linear' }
  ]);
});

test('every preset hits exactly 0 at t=0 and exactly 1 at t=1', () => {
  for (const { id } of EASES) {
    const f = easeFn(id);
    assert.equal(f(0), 0, `${id} at 0`);
    assert.equal(f(1), 1, `${id} at 1`);
  }
});

test('custom bezier specs also hit exactly 0 and 1 at the ends', () => {
  const f = easeFn({ bezier: [0.1, -1.5, 0.9, 2.5] });
  assert.equal(f(0), 0);
  assert.equal(f(1), 1);
});

test('smooth is symmetric around the midpoint', () => {
  const f = easeFn('smooth');
  assert.ok(Math.abs(f(0.5) - 0.5) < 1e-6);
  assert.ok(Math.abs(f(0.25) + f(0.75) - 1) < 1e-6);
});

test('overshoot exceeds 1 somewhere', () => {
  assert.ok(Math.max(...sampleValues(easeFn('overshoot'))) > 1);
});

test('elastic exceeds 1, ends at 1, and oscillates 2-3 times past 1', () => {
  const vals = sampleValues(easeFn('elastic'), 2000);
  assert.ok(Math.max(...vals) > 1.2);
  assert.equal(vals[vals.length - 1], 1);
  let peaksAboveOne = 0;
  for (let i = 1; i < vals.length - 1; i++) {
    if (vals[i] > 1 && vals[i] > vals[i - 1] && vals[i] >= vals[i + 1]) peaksAboveOne++;
  }
  assert.ok(peaksAboveOne >= 2 && peaksAboveOne <= 3, `peaks above 1: ${peaksAboveOne}`);
});

test('bounce never exceeds 1 and is non-monotonic', () => {
  const vals = sampleValues(easeFn('bounce'));
  assert.ok(Math.max(...vals) <= 1 + 1e-9);
  let decreased = false;
  for (let i = 1; i < vals.length; i++) {
    if (vals[i] < vals[i - 1] - 1e-9) {
      decreased = true;
      break;
    }
  }
  assert.ok(decreased, 'expected at least one downward step');
});

test('accelerate is below 0.5 at midpoint and slow-down is above', () => {
  assert.ok(easeFn('accelerate')(0.5) < 0.5);
  assert.ok(easeFn('slow-down')(0.5) > 0.5);
});

test('custom bezier [0,0,1,1] is linear', () => {
  const f = easeFn({ bezier: [0, 0, 1, 1] });
  for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    assert.ok(Math.abs(f(t) - t) < 1e-6, `t=${t}`);
  }
});

test('natural (CSS "ease" curve) matches the known midpoint value', () => {
  // CSS ease, cubic-bezier(.25,.1,.25,1), gives about 0.8024 at x=0.5.
  assert.ok(Math.abs(easeFn('natural')(0.5) - 0.8024) < 1e-3);
});

test('bezier solver agrees with an independent bisection reference', () => {
  const specs = [
    [0.45, 0, 0.55, 1],
    [0.16, 1, 0.3, 1],
    [0.7, 0, 0.84, 0],
    [0.34, 1.56, 0.64, 1],
    [0.9, -0.5, 0.1, 1.7]
  ];
  for (const [x1, y1, x2, y2] of specs) {
    const mine = easeFn({ bezier: [x1, y1, x2, y2] });
    const ref = referenceBezier(x1, y1, x2, y2);
    for (const t of [0.05, 0.2, 0.5, 0.8, 0.95]) {
      assert.ok(Math.abs(mine(t) - ref(t)) < 1e-5, `spec ${x1},${y1},${x2},${y2} at ${t}`);
    }
  }
});

test('unknown spec falls back to smooth', () => {
  const smooth = easeFn('smooth');
  for (const spec of ['nope', 'constructor', undefined, null, 42, { bezier: [1, 2, 3] }, { foo: 1 }]) {
    const f = easeFn(spec);
    for (const t of [0.2, 0.5, 0.8]) assert.equal(f(t), smooth(t));
  }
});

test('custom bezier x values are clamped to 0..1', () => {
  const clamped = easeFn({ bezier: [-5, 0, 5, 1] });
  const reference = easeFn({ bezier: [0, 0, 1, 1] });
  for (const t of [0.2, 0.5, 0.8]) {
    assert.ok(Math.abs(clamped(t) - reference(t)) < 1e-9, `t=${t}`);
  }
});

test('easeCss returns a cubic-bezier string for a bezier preset', () => {
  assert.equal(easeCss('smooth'), 'cubic-bezier(0.45, 0, 0.55, 1)');
  assert.equal(easeCss('overshoot'), 'cubic-bezier(0.34, 1.56, 0.64, 1)');
});

test('easeCss rounds custom bezier numbers to 3 decimals', () => {
  assert.equal(easeCss({ bezier: [0.12345, 0, 2, 1] }), 'cubic-bezier(0.123, 0, 1, 1)');
});

test('easeCss returns "linear" for linear', () => {
  assert.equal(easeCss('linear'), 'linear');
});

test('easeCss emits 40 sampled values for elastic and bounce', () => {
  for (const id of ['elastic', 'bounce']) {
    const css = easeCss(id);
    assert.ok(css.startsWith('linear(0'), `${id} starts`);
    assert.ok(css.endsWith(', 1)'), `${id} ends`);
    const inner = css.slice('linear('.length, -1).split(', ');
    assert.equal(inner.length, 40, `${id} count`);
    for (const v of inner) assert.ok(/^-?\d+(\.\d{1,4})?$/.test(v), `${id} value ${v}`);
  }
});

test('curvePath starts with M, has 48 points, and stays inside the box', () => {
  const w = 100;
  const h = 40;
  for (const spec of ['overshoot', 'elastic', 'bounce', 'linear']) {
    const d = curvePath(spec, w, h);
    assert.ok(d.startsWith('M'), spec);
    const points = d.match(/[ML] [-\d.]+ [-\d.]+/g);
    assert.equal(points.length, 48, spec);
    for (const p of points) {
      const [, x, y] = p.split(' ');
      assert.ok(Number(x) >= 0 && Number(x) <= w, `${spec} x ${x}`);
      assert.ok(Number(y) >= 0 && Number(y) <= h, `${spec} y ${y}`);
    }
  }
});

test('curvePath maps y=0 near the bottom and y=1 near the top with pad headroom', () => {
  const d = curvePath('linear', 100, 40);
  const pts = d.match(/[ML] [-\d.]+ [-\d.]+/g);
  const [, x0, y0] = pts[0].split(' ');
  const [, xN, yN] = pts[pts.length - 1].split(' ');
  assert.equal(Number(x0), 0);
  assert.equal(Number(xN), 100);
  assert.equal(Number(y0), 30); // (1 - 0.25) * 40
  assert.equal(Number(yN), 10); // 0.25 * 40
});

test('curvePath numbers are rounded to one decimal place', () => {
  const d = curvePath('natural', 333, 77);
  for (const n of d.match(/-?\d+\.\d+/g) || []) {
    assert.ok(/^-?\d+\.\d$/.test(n), n);
  }
});

test('keyframes returns the expected two-item arrays for each prop', () => {
  const expected = {
    x: [{ translate: '-80px 0' }, { translate: '0px 0' }],
    y: [{ translate: '0 60px' }, { translate: '0 0px' }],
    scale: [{ scale: '0.8' }, { scale: '1' }],
    fade: [{ opacity: '0' }, { opacity: '1' }],
    rotate: [{ rotate: '-15deg' }, { rotate: '0deg' }],
    blur: [{ filter: 'blur(12px)' }, { filter: 'blur(0px)' }]
  };
  for (const p of PROPS) {
    const kf = keyframes(cleanAnim({ prop: p.id }));
    assert.deepEqual(kf, expected[p.id], p.id);
  }
});

test('keyframes returns null for a missing or unknown prop', () => {
  assert.equal(keyframes(null), null);
  assert.equal(keyframes({ prop: 'evil', from: 0, to: 1 }), null);
});

test('PROPS has the specified ids, units and ranges', () => {
  const rows = PROPS.map((p) => [p.id, p.name, p.unit, p.from, p.to, p.min, p.max]);
  assert.deepEqual(rows, [
    ['x', 'Move across', 'px', -80, 0, -2000, 2000],
    ['y', 'Move up/down', 'px', 60, 0, -2000, 2000],
    ['scale', 'Scale', '%', 80, 100, 0, 1000],
    ['fade', 'Fade', '%', 0, 100, 0, 100],
    ['rotate', 'Rotate', 'deg', -15, 0, -1080, 1080],
    ['blur', 'Blur', 'px', 12, 0, 0, 80]
  ]);
});

test('cleanAnim rejects junk input', () => {
  for (const raw of [null, undefined, 'x', 42, [], [{ prop: 'x' }], {}, { prop: 'evil' }, { prop: 'constructor' }, { prop: '__proto__' }, { prop: 5 }]) {
    assert.equal(cleanAnim(raw), null, JSON.stringify(raw));
  }
});

test('cleanAnim clamps out-of-range numbers', () => {
  assert.deepEqual(cleanAnim({ prop: 'scale', from: -5, to: 5000, dur: 999, delay: -3 }), {
    prop: 'scale', from: 0, to: 1000, dur: 20, delay: 0, ease: 'smooth', repeat: 'once', start: 'view'
  });
  assert.equal(cleanAnim({ prop: 'x', dur: 0 }).dur, 0.05);
  assert.equal(cleanAnim({ prop: 'x', delay: 100 }).delay, 20);
  assert.equal(cleanAnim({ prop: 'fade', from: 150, to: -10 }).from, 100);
  assert.equal(cleanAnim({ prop: 'fade', from: 150, to: -10 }).to, 0);
});

test('cleanAnim falls back to prop defaults for missing or non-finite numbers', () => {
  const a = cleanAnim({ prop: 'x', from: NaN, to: Infinity, dur: '2', delay: null });
  assert.equal(a.from, -80);
  assert.equal(a.to, 0);
  assert.equal(a.dur, 1);
  assert.equal(a.delay, 0);
  const b = cleanAnim({ prop: 'x', from: '5' });
  assert.equal(b.from, -80);
});

test('cleanAnim drops unknown keys', () => {
  const a = cleanAnim({ prop: 'blur', from: 5, extra: 'x', __proto__: { polluted: true }, script: '<b>' });
  assert.deepEqual(Object.keys(a).sort(), ['delay', 'dur', 'ease', 'from', 'prop', 'repeat', 'start', 'to']);
  assert.equal(a.polluted, undefined);
});

test('cleanAnim applies defaults correctly', () => {
  assert.deepEqual(cleanAnim({ prop: 'x' }), {
    prop: 'x', from: -80, to: 0, dur: 1, delay: 0, ease: 'smooth', repeat: 'once', start: 'view'
  });
});

test('cleanAnim accepts valid preset ids and repeat/start values', () => {
  const a = cleanAnim({ prop: 'y', ease: 'elastic', repeat: 'yoyo', start: 'hover' });
  assert.equal(a.ease, 'elastic');
  assert.equal(a.repeat, 'yoyo');
  assert.equal(a.start, 'hover');
  assert.equal(cleanAnim({ prop: 'y', ease: 'linear', repeat: 'loop', start: 'load' }).ease, 'linear');
});

test('cleanAnim replaces invalid ease, repeat and start with defaults', () => {
  const a = cleanAnim({ prop: 'x', ease: 'bogus', repeat: 'boom', start: 'never' });
  assert.equal(a.ease, 'smooth');
  assert.equal(a.repeat, 'once');
  assert.equal(a.start, 'view');
  assert.equal(cleanAnim({ prop: 'x', ease: { bezier: [1, 2, 3] } }).ease, 'smooth');
  assert.equal(cleanAnim({ prop: 'x', ease: 7 }).ease, 'smooth');
});

test('cleanAnim sanitises custom bezier: x clamped 0..1, y clamped -2..3', () => {
  const a = cleanAnim({ prop: 'x', ease: { bezier: [2, 5, -1, -9] } });
  assert.deepEqual(a.ease, { bezier: [1, 3, 0, -2] });
  const b = cleanAnim({ prop: 'x', ease: { bezier: [0.2, 0.4, 0.6, 0.8] } });
  assert.deepEqual(b.ease, { bezier: [0.2, 0.4, 0.6, 0.8] });
});

test('cleanAnim rejects bezier arrays with non-finite or wrong-length values', () => {
  assert.equal(cleanAnim({ prop: 'x', ease: { bezier: [0, 0, 1, NaN] } }).ease, 'smooth');
  assert.equal(cleanAnim({ prop: 'x', ease: { bezier: ['0', 0, 1, 1] } }).ease, 'smooth');
  assert.equal(cleanAnim({ prop: 'x', ease: { bezier: [0, 0, 1, 1, 1] } }).ease, 'smooth');
});
