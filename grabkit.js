// grabkit.js: returns SVG strings and PNG data URLs from DOM elements. Never downloads.
const RkGrab = (() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const XLINK_NS = 'http://www.w3.org/1999/xlink';
  const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';
  const MAX_PIXELS = 16e6;
  const MAX_IMG_WIDTH = 2400;
  const SVG_PROPS = ['fill', 'stroke', 'stroke-width', 'opacity', 'fill-opacity',
    'stroke-opacity', 'font-family', 'font-size', 'font-weight'];

  // Pair each original node with its clone (same tree order).
  function treePairs(orig, clone) {
    const o = [orig, ...orig.querySelectorAll('*')];
    const c = [clone, ...clone.querySelectorAll('*')];
    return o.map((n, i) => [n, c[i]]);
  }

  // Copy computed styles onto the clone. props = list, or all non-animation props when omitted.
  function inlineStyles(orig, clone, props) {
    for (const [o, c] of treePairs(orig, clone)) {
      const cs = getComputedStyle(o);
      if (props) {
        props.forEach(p => c.style.setProperty(p, cs.getPropertyValue(p)));
      } else {
        for (let i = 0; i < cs.length; i++) {
          const p = cs[i];
          if (!/^(transition|animation)/.test(p)) c.style.setProperty(p, cs.getPropertyValue(p));
        }
      }
    }
  }

  // Replace <use href="#id"> with a copy of the referenced node (symbols become nested svg).
  function resolveUses(root) {
    for (const use of [...root.querySelectorAll('use')]) {
      const href = use.getAttribute('href') || use.getAttributeNS(XLINK_NS, 'href') || '';
      const doc = use.ownerDocument;
      const target = href.startsWith('#') ? doc.getElementById(href.slice(1)) : null;
      if (!target) continue;
      const copy = target.cloneNode(true);
      inlineStyles(target, copy, SVG_PROPS);
      copy.removeAttribute('id');
      copy.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
      const isSymbol = target.localName === 'symbol';
      const wrap = doc.createElementNS(SVG_NS, isSymbol ? 'svg' : 'g');
      for (const a of use.attributes) {
        if (!['href', 'x', 'y', 'width', 'height', 'transform'].includes(a.name)) {
          wrap.setAttribute(a.name, a.value);
        }
      }
      if (isSymbol) {
        ['viewBox', 'preserveAspectRatio'].forEach(a => {
          if (copy.hasAttribute(a)) wrap.setAttribute(a, copy.getAttribute(a));
        });
        ['x', 'y', 'width', 'height'].forEach(a => wrap.setAttribute(a, use.getAttribute(a) || '100%'));
        wrap.append(...copy.childNodes);
      } else {
        wrap.append(copy);
        const x = parseFloat(use.getAttribute('x')) || 0;
        const y = parseFloat(use.getAttribute('y')) || 0;
        const t = [use.getAttribute('transform'), (x || y) ? `translate(${x} ${y})` : ''];
        const tr = t.filter(Boolean).join(' ');
        if (tr) wrap.setAttribute('transform', tr);
      }
      use.replaceWith(wrap);
    }
  }

  // Build the SVG text plus its CSS size. Returns null for non-SVG elements.
  function buildSvg(el) {
    if (!el || el.namespaceURI !== SVG_NS) return null;
    const clone = el.cloneNode(true);
    let root = clone;
    let box = el.getBoundingClientRect();
    if (el.localName !== 'svg') {
      // Child shape: wrap just this shape in its own svg sized to its bbox.
      let bb;
      try { bb = el.getBBox(); } catch (e) { bb = { x: 0, y: 0, width: 0, height: 0 }; }
      box = { width: bb.width, height: bb.height };
      root = el.ownerDocument.createElementNS(SVG_NS, 'svg');
      root.setAttribute('viewBox', `${bb.x} ${bb.y} ${bb.width} ${bb.height}`);
      root.appendChild(clone);
    }
    inlineStyles(el, clone, SVG_PROPS);
    resolveUses(root);
    root.setAttributeNS(XMLNS_NS, 'xmlns', SVG_NS);
    if (!root.hasAttribute('width')) root.setAttribute('width', box.width);
    if (!root.hasAttribute('height')) root.setAttribute('height', box.height);
    return { text: new XMLSerializer().serializeToString(root), w: box.width, h: box.height };
  }

  // Serialize an SVG element to a standalone SVG string, or null for non-SVG input.
  function svgOf(el) {
    const info = buildSvg(el);
    return info ? info.text : null;
  }

  // Resolve on load, reject on error or after 5s.
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const timer = setTimeout(() => reject(new Error('image timeout')), 5000);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); reject(new Error('image error')); };
      img.src = src;
    });
  }

  // Draw a loaded image (or SVG image) to a canvas at w*scale x h*scale, under the pixel cap.
  function drawToPng(img, w, h, scale) {
    const s = Math.min(scale, Math.sqrt(MAX_PIXELS / (w * h)));
    const W = Math.max(1, Math.round(w * s));
    const H = Math.max(1, Math.round(h * s));
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.getContext('2d').drawImage(img, 0, 0, W, H);
    return canvas.toDataURL('image/png'); // throws if the canvas is tainted
  }

  // Data URL for a loaded <img>, or null when it cannot be drawn (tainted, not loaded).
  function imgDataUrl(img) {
    if (!img.complete || !img.naturalWidth) return null;
    try {
      const w = Math.min(img.naturalWidth, MAX_IMG_WIDTH);
      return drawToPng(img, w, img.naturalHeight * (w / img.naturalWidth), 1);
    } catch (e) { return null; }
  }

  // Render any element to a PNG data URL, or null on failure.
  async function pngOf(el, scale = 2) {
    try {
      if (!el) return null;
      if (!(scale > 0)) scale = 2;
      if (el.localName === 'canvas') return el.toDataURL('image/png');
      if (el.localName === 'img') {
        if (!el.naturalWidth) return null;
        // Natural size, capped at 2400px wide; toDataURL throws if tainted and the catch returns null.
        const w = Math.min(el.naturalWidth, MAX_IMG_WIDTH);
        return drawToPng(el, w, el.naturalHeight * (w / el.naturalWidth), 1);
      }
      if (el.namespaceURI === SVG_NS) {
        const info = buildSvg(el);
        if (!info || !info.w || !info.h) return null;
        const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(info.text));
        return drawToPng(img, info.w, info.h, scale);
      }
      // Anything else: foreignObject with a styled clone.
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const clone = el.cloneNode(true);
      inlineStyles(el, clone);
      clone.style.margin = '0';
      const origImgs = [...el.querySelectorAll('img')];
      const cloneImgs = [...clone.querySelectorAll('img')];
      origImgs.forEach((oi, i) => {
        const url = imgDataUrl(oi);
        if (url) { cloneImgs[i].setAttribute('src', url); cloneImgs[i].removeAttribute('srcset'); }
      });
      const xhtml = new XMLSerializer().serializeToString(clone);
      const svg = `<svg xmlns="${SVG_NS}" width="${r.width}" height="${r.height}">` +
        `<foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
      const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
      return drawToPng(img, r.width, r.height, scale);
    } catch (e) {
      return null;
    }
  }

  return { svgOf, pngOf };
})();
if (typeof module !== 'undefined') module.exports = RkGrab;
