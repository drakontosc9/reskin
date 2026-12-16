/* motionkit.js - easing curves, SVG curve sampling, CSS easing strings and
 * sanitising of untrusted animation specs. Pure functions, no DOM, no deps.
 */
const RkMotion = (() => {
  'use strict';

  // Cubic-bezier control points (x1, y1, x2, y2) for the bezier presets.
  const BEZIER_PRESETS = {
    'smooth': [0.45, 0, 0.55, 1],
    'natural': [0.25, 0.1, 0.25, 1],
    'slow-down': [0.16, 1, 0.3, 1],
    'accelerate': [0.7, 0, 0.84, 0],
    'overshoot': [0.34, 1.56, 0.64, 1]
  };

  const EASES = [
    { id: 'smooth', name: 'Smooth' },
    { id: 'natural', name: 'Natural' },
    { id: 'slow-down', name: 'Slow down' },
    { id: 'accelerate', name: 'Accelerate' },
    { id: 'elastic', name: 'Elastic' },
    { id: 'bounce', name: 'Bounce' },
    { id: 'overshoot', name: 'Overshoot' },
    { id: 'linear', name: 'Linear' }
  ];

  const EASE_IDS = EASES.map((e) => e.id);
  const DEFAULT_EASE = 'smooth';

  const PROPS = [
    { id: 'x', name: 'Move across', unit: 'px', from: -80, to: 0, min: -2000, max: 2000 },
    { id: 'y', name: 'Move up/down', unit: 'px', from: 60, to: 0, min: -2000, max: 2000 },
    { id: 'scale', name: 'Scale', unit: '%', from: 80, to: 100, min: 0, max: 1000 },
    { id: 'fade', name: 'Fade', unit: '%', from: 0, to: 100, min: 0, max: 100 },
    { id: 'rotate', name: 'Rotate', unit: 'deg', from: -15, to: 0, min: -1080, max: 1080 },
    { id: 'blur', name: 'Blur', unit: 'px', from: 12, to: 0, min: 0, max: 80 }
  ];

  const isFiniteNum = (v) => typeof v === 'number' && isFinite(v);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const roundTo = (v, digits) => {
    const k = Math.pow(10, digits);
    return Math.round(v * k) / k + 0; // + 0 turns -0 into 0
  };
  const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isBezierArray = (p) => Array.isArray(p) && p.length === 4 && p.every(isFiniteNum);

  // Builds y(t) for a cubic-bezier curve. x(t) is inverted with Newton's
  // method, falling back to bisection when Newton does not converge.
  function makeBezier(x1, y1, x2, y2) {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;

    const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
    const sampleY = (t) => ((ay * t + by) * t + cy) * t;
    const slopeX = (t) => (3 * ax * t + 2 * bx) * t + cx;

    const solveT = (x) => {
      let t = x;
      for (let i = 0; i < 8; i++) {
        const err = sampleX(t) - x;
        if (Math.abs(err) < 1e-7) return t;
        const d = slopeX(t);
        if (Math.abs(d) < 1e-7) break;
        t = clamp(t - err / d, 0, 1);
      }
      let lo = 0;
      let hi = 1;
      t = x;
      for (let i = 0; i < 100; i++) {
        const err = sampleX(t) - x;
        if (Math.abs(err) < 1e-7) return t;
        if (err > 0) hi = t;
        else lo = t;
        t = (lo + hi) / 2;
      }
      return t;
    };

    return (x) => sampleY(solveT(x));
  }

  // Maps a spec (preset id, or { bezier: [...] }) onto a canonical form:
  // a preset id string, or { bezier: [x1, y1, x2, y2] } with x clamped to 0..1.
  function normalizeSpec(spec) {
    if (isPlainObject(spec)) {
      if (isBezierArray(spec.bezier)) {
        const b = spec.bezier;
        return { bezier: [clamp(b[0], 0, 1), b[1], clamp(b[2], 0, 1), b[3]] };
      }
      return DEFAULT_EASE;
    }
    return EASE_IDS.indexOf(spec) !== -1 ? spec : DEFAULT_EASE;
  }

  // Closes the ends exactly: 0 at t <= 0 (and NaN), 1 at t >= 1.
  const withExactEnds = (f) => (t) => {
    if (!(t > 0)) return 0;
    if (t >= 1) return 1;
    return f(t);
  };

  // Elastic out. The tail term is subtracted so the curve ends exactly on 1.
  const elasticRaw = (t) => Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * 2 * Math.PI / 3);
  const elasticTail = elasticRaw(1);
  const elasticOut = (t) => 1 + elasticRaw(t) - elasticTail * t;

  // Bounce out: four parabolic arcs, each peaking at exactly 1.
  const bounceOut = (t) => {
    const n = 7.5625;
    const d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) {
      const u = t - 1.5 / d;
      return n * u * u + 0.75;
    }
    if (t < 2.5 / d) {
      const u = t - 2.25 / d;
      return n * u * u + 0.9375;
    }
    const u = t - 2.625 / d;
    return n * u * u + 0.984375;
  };

  // Returns y for t in 0..1. Ends are exactly 0 and 1 for every spec.
  function easeFn(spec) {
    const n = normalizeSpec(spec);
    if (isPlainObject(n)) {
      return withExactEnds(makeBezier(n.bezier[0], n.bezier[1], n.bezier[2], n.bezier[3]));
    }
    if (n === 'linear') return withExactEnds((t) => t);
    if (n === 'elastic') return withExactEnds(elasticOut);
    if (n === 'bounce') return withExactEnds(bounceOut);
    const p = BEZIER_PRESETS[n];
    return withExactEnds(makeBezier(p[0], p[1], p[2], p[3]));
  }

  const formatBezier = (p) => 'cubic-bezier(' + p.map((v) => roundTo(v, 3)).join(', ') + ')';

  // Returns a CSS easing string for the spec.
  function easeCss(spec) {
    const n = normalizeSpec(spec);
    if (isPlainObject(n)) return formatBezier(n.bezier);
    if (n === 'linear') return 'linear';
    if (n === 'elastic' || n === 'bounce') {
      const f = easeFn(n);
      const pts = [];
      for (let i = 0; i < 40; i++) pts.push(roundTo(f(i / 39), 4));
      return 'linear(' + pts.join(', ') + ')';
    }
    return formatBezier(BEZIER_PRESETS[n]);
  }

  // Returns an SVG path "M x y L x y ..." (48 samples) for y over t in a w x h box.
  // y=0 sits near the bottom and y=1 near the top, with pad*h headroom on each side.
  function curvePath(spec, w, h, pad) {
    const W = isFiniteNum(w) ? w : 0;
    const H = isFiniteNum(h) ? h : 0;
    const P = isFiniteNum(pad) ? clamp(pad, 0, 0.49) : 0.25;
    const f = easeFn(spec);
    const span = H * (1 - 2 * P);
    const parts = [];
    for (let i = 0; i < 48; i++) {
      const t = i / 47;
      const x = roundTo(t * W, 1);
      const y = roundTo(H * P + (1 - f(t)) * span, 1);
      parts.push((i === 0 ? 'M ' : 'L ') + x + ' ' + y);
    }
    return parts.join(' ');
  }

  const KEYFRAME_VALUE = {
    x: (v) => ({ translate: v + 'px 0' }),
    y: (v) => ({ translate: '0 ' + v + 'px' }),
    scale: (v) => ({ scale: String(v / 100) }),
    fade: (v) => ({ opacity: String(v / 100) }),
    rotate: (v) => ({ rotate: v + 'deg' }),
    blur: (v) => ({ filter: 'blur(' + v + 'px)' })
  };

  // Takes a cleaned animation (see cleanAnim) and returns a two-item WAAPI
  // keyframe array using individual CSS properties. Returns null for an unknown prop.
  function keyframes(a) {
    const prop = a && PROPS.find((p) => p.id === a.prop);
    if (!prop) return null;
    const at = KEYFRAME_VALUE[prop.id];
    return [at(a.from), at(a.to)];
  }

  const pick = (v, allowed, fallback) => (typeof v === 'string' && allowed.indexOf(v) !== -1 ? v : fallback);

  function cleanEase(e) {
    if (typeof e === 'string') return EASE_IDS.indexOf(e) !== -1 ? e : DEFAULT_EASE;
    if (isPlainObject(e) && isBezierArray(e.bezier)) {
      const b = e.bezier;
      return { bezier: [clamp(b[0], 0, 1), clamp(b[1], -2, 3), clamp(b[2], 0, 1), clamp(b[3], -2, 3)] };
    }
    return DEFAULT_EASE;
  }

  // Sanitises an untrusted animation object. Returns null if unusable,
  // otherwise a new object with only the known keys.
  function cleanAnim(raw) {
    if (!isPlainObject(raw)) return null;
    const prop = PROPS.find((p) => p.id === raw.prop);
    if (!prop) return null;
    const num = (v, fallback, lo, hi) => (isFiniteNum(v) ? clamp(v, lo, hi) : fallback);
    return {
      prop: prop.id,
      from: num(raw.from, prop.from, prop.min, prop.max),
      to: num(raw.to, prop.to, prop.min, prop.max),
      dur: num(raw.dur, 1, 0.05, 20),
      delay: num(raw.delay, 0, 0, 20),
      ease: cleanEase(raw.ease),
      repeat: pick(raw.repeat, ['once', 'loop', 'yoyo'], 'once'),
      start: pick(raw.start, ['load', 'view', 'hover'], 'view')
    };
  }

  return { EASES, easeFn, easeCss, curvePath, PROPS, keyframes, cleanAnim };
})();

if (typeof module !== 'undefined') module.exports = RkMotion;
