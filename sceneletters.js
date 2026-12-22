/* Words in 3D scenes built from separate pieces, one mesh per letter: found, read, and changed as one word.
   lettersHook runs inside the page (scenetext.js puts it in <head>, before the page's scripts), so it stands alone. It works on
   three.js in any build, minified or React: three announces its scenes and renderers to window.__THREE_DEVTOOLS__.

   A piece is one of: an object with its own text (troika, SpriteText…), a plane whose picture is a canvas with one letter
   drawn on it, or a solid shape, which is read by comparing its outline with letters in common typefaces.
   Changing a word keeps each piece's object, so whatever moves the letters goes on moving them: only the shape or the
   picture is swapped. New shapes are traced from a typeface on a canvas, at the old letters' size, depth and baseline.
   Extra letters ride on the last piece. */
(() => {
  // earcut 3.2.5, https://github.com/mapbox/earcut, ISC License, Copyright (c) 2026, Mapbox
  const EARCUT = String.raw`(()=>{var B=new Set,P=[],X=!1;function D(t,n,e=2){let r=n&&n.length,i=r?n[0]*e:t.length;B.size&&B.clear();let x=G(t,0,i,e,!0),l=[];if(!x||x.next===x.prev)return l;let o=0,f=0,c=0;if(r&&(x=xt(t,n,x,e)),t.length>80*e){o=t[0],f=t[1];let s=o,M=f;for(let v=e;v<i;v+=e){let y=t[v],u=t[v+1];y<o&&(o=y),u<f&&(f=u),y>s&&(s=y),u>M&&(M=u)}c=Math.max(s-o,M-f),c=c!==0?32767/c:0}for(I(x,l,o,f,c);P.length;)I(P.pop(),l,o,f,c);return l}function G(t,n,e,r,i){let x=null;if(i===Mt(t,n,e,r)>0)for(let l=n;l<e;l+=r)x=V(l/r|0,t[l],t[l+1],x);else for(let l=e-r;l>=n;l-=r)x=V(l/r|0,t[l],t[l+1],x);return x&&a(x,x.next)&&(L(x),x=x.next),x}function F(t,n=t){let e=n===t,r=t,i;do i=!1,r!==r.next&&(B.size===0||!B.has(r))&&(a(r,r.next)||p(r.prev,r,r.next)===0)?((e||r===n)&&(n=r.prev),X=!0,L(r),r=r.prev,i=!0):(e||r!==n)&&(r=r.next,i=!e);while(i||r!==n);return n}function I(t,n,e,r,i){i&&yt(t,e,r,i);let x=t,l=!1,o=i?tt(t):!1;for(;t.prev!==t.next;){let f=t.prev,c=t.next;if(p(f,t,c)<0&&(o||(i?et(t,e,r,i):nt(t)))){n.push(f.i,t.i,c.i),L(t),t=c,x=c;continue}if(o=!1,t=c,t===x){if(X=!1,t=F(t),X){x=t;continue}if(!l){t=rt(t,n),x=t,l=!0;continue}it(t);break}}}function tt(t){let n=t;do{if(p(n.prev,n,n.next)>=0)return!1;n=n.next}while(n!==t);return!0}function nt(t){let n=t.prev,e=t,r=t.next,i=n.x,x=e.x,l=r.x,o=n.y,f=e.y,c=r.y,s=Math.min(i,x,l),M=Math.min(o,f,c),v=Math.max(i,x,l),y=Math.max(o,f,c),u=r.next;for(;u!==n;){if(u.x>=s&&u.x<=v&&u.y>=M&&u.y<=y&&!(i===u.x&&o===u.y)&&E(i,o,x,f,l,c,u.x,u.y)&&p(u.prev,u,u.next)>=0)return!1;u=u.next}return!0}function et(t,n,e,r){let i=t.prev,x=t,l=t.next,o=i.x,f=x.x,c=l.x,s=i.y,M=x.y,v=l.y,y=Math.min(o,f,c),u=Math.min(s,M,v),A=Math.max(o,f,c),C=Math.max(s,M,v),q=N(y,u,n,e,r),d=N(A,C,n,e,r),g=t.prevZ;for(;g&&g.z>=q;){if(g.x>=y&&g.x<=A&&g.y>=u&&g.y<=C&&g!==l&&!(o===g.x&&s===g.y)&&E(o,s,f,M,c,v,g.x,g.y)&&p(g.prev,g,g.next)>=0)return!1;g=g.prevZ}let w=t.nextZ;for(;w&&w.z<=d;){if(w.x>=y&&w.x<=A&&w.y>=u&&w.y<=C&&w!==l&&!(o===w.x&&s===w.y)&&E(o,s,f,M,c,v,w.x,w.y)&&p(w.prev,w,w.next)>=0)return!1;w=w.nextZ}return!0}function rt(t,n){let e=t,r=!1;do{let i=e.prev,x=e.next.next;W(i,e,e.next,x,!1)&&H(i,x)&&H(x,i)&&(n.push(i.i,e.i,x.i),L(e),L(e.next),e=t=x,r=!0),e=e.next}while(e!==t);return r?F(e):e}function it(t){let n=t;do{let e=n.next.next;for(;e!==n.prev;){if(n.i!==e.i&&vt(n,e)){let r=$(n,e);n=F(n,n.next),r=F(r,r.next),P.push(r,n);return}e=e.next}n=n.next}while(n!==t)}var O=!1;function xt(t,n,e,r){let i=[];for(let x=0,l=n.length;x<l;x++){let o=n[x]*r,f=x<l-1?n[x+1]*r:t.length,c=G(t,o,f,r,!1);c===c.next&&B.add(c),i.push(pt(c))}i.sort(lt),ft(t.length/r,n.length),Q(e,e),O=!0;for(let x=0;x<i.length;x++)e=ot(i[x],e);return O=!1,F(e)}function lt(t,n){return t.x-n.x||t.y-n.y||(t.next.y-t.y)/(t.next.x-t.x)-(n.next.y-n.y)/(n.next.x-n.x)}function ot(t,n){let e=ut(t,n);if(!e)return n;let r=$(e,t),i=r.next;Q(e,i.next),F(r.prev,r);let x=e.prev;return p(x,e,t)===0&&(x.x-e.x)*(t.x-e.x)+(x.y-e.y)*(t.y-e.y)<0?e:F(e,e.next)}var J=16,h=new Float64Array(0),Y=0,T=[],j=[];function ft(t,n){let e=Math.ceil((t+2*n)/J)+n+2;h.length<e*4&&(h=new Float64Array(e*4)),Y=0}function Q(t,n){let e=t;do{let r=Y++;T[r]=e;let i=e.x,x=e.y,l=e.x,o=e.y,f=0;do{let s=e.next;e.z=r,s.x<i&&(i=s.x),s.x>l&&(l=s.x),s.y<x&&(x=s.y),s.y>o&&(o=s.y),e=s}while(++f<J&&e!==n);j[r]=e;let c=r*4;h[c]=i,h[c+1]=x,h[c+2]=l,h[c+3]=o}while(e!==n)}function ct(t,n){let e=t.z*4;n.x<h[e]&&(h[e]=n.x),n.y<h[e+1]&&(h[e+1]=n.y),n.x>h[e+2]&&(h[e+2]=n.x),n.y>h[e+3]&&(h[e+3]=n.y)}function K(t){let n=j[t];for(;n.prev.next!==n;)n=n.next;return j[t]=n,n}function R(t){let n=T[t];for(;n.prev.next!==n;)n=n.next;return T[t]=n,n}function ut(t,n){let e=n,r=t.x,i=t.y,x=-1/0,l;if(a(t,e))return e;for(let v=0,y=0;v<Y;v++,y+=4){if(i<h[y+1]||i>h[y+3]||h[y]>r||h[y+2]<=x)continue;let u=K(v);e=R(v);do{if(a(t,e.next))return e.next;if(i<=e.y&&i>=e.next.y&&e.next.y!==e.y){let A=e.x+(i-e.y)*(e.next.x-e.x)/(e.next.y-e.y);if(A<=r&&A>x&&(x=A,l=e.x<e.next.x?e:e.next,A===r))return l}e=e.next}while(e!==u)}if(!l)return null;let o=l.x,f=l.y,c=Math.min(i,f),s=Math.max(i,f),M=1/0;for(let v=0,y=0;v<Y;v++,y+=4){if(h[y+2]<o||h[y]>r||h[y+3]<c||h[y+1]>s)continue;let u=K(v);e=R(v);do{if(r>=e.x&&e.x>=o&&r!==e.x&&E(i<f?r:x,i,o,f,i<f?x:r,i,e.x,e.y)){let A=Math.abs(i-e.y)/(r-e.x);(H(e,t)||e.y===i&&e.next.y===i&&e.next.x>r)&&(A<M||A===M&&(e.x>l.x||e.x===l.x&&st(l,e)))&&(l=e,M=A)}e=e.next}while(e!==u)}return l}function st(t,n){return p(t.prev,t,n.prev)<0&&p(n.next,t,t.next)<0}var m=[],Z=[],k=new Uint32Array(0),z=new Uint32Array(0),b=new Uint32Array(256);function yt(t,n,e,r){let i=t,x=0;do i.z=N(i.x,i.y,n,e,r),m[x++]=i,i=i.next;while(i!==t);ht(x);let l=null;for(let o=0;o<x;o++){let f=m[o];f.prevZ=l,l&&(l.nextZ=f),l=f}l.nextZ=null,m.fill(null,0,x),Z.fill(null,0,x)}function ht(t){if(t<=32){for(let n=1;n<t;n++){let e=m[n],r=e.z,i=n-1;for(;i>=0&&m[i].z>r;)m[i+1]=m[i],i--;m[i+1]=e}return}k.length<t&&(k=new Uint32Array(t),z=new Uint32Array(t),Z=new Array(t));for(let n=0;n<t;n++)k[n]=m[n].z;S(t,m,k,Z,z,0),S(t,Z,z,m,k,8),S(t,m,k,Z,z,16),S(t,Z,z,m,k,24)}function S(t,n,e,r,i,x){b.fill(0);for(let o=0;o<t;o++)b[e[o]>>>x&255]++;let l=0;for(let o=0;o<256;o++){let f=b[o];b[o]=l,l+=f}for(let o=0;o<t;o++){let f=e[o],c=b[f>>>x&255]++;r[c]=n[o],i[c]=f}}function N(t,n,e,r,i){return t=(t-e)*i|0,n=(n-r)*i|0,t=(t|t<<8)&16711935,t=(t|t<<4)&252645135,t=(t|t<<2)&858993459,t=(t|t<<1)&1431655765,n=(n|n<<8)&16711935,n=(n|n<<4)&252645135,n=(n|n<<2)&858993459,n=(n|n<<1)&1431655765,t|n<<1}function pt(t){let n=t,e=t;do(n.x<e.x||n.x===e.x&&n.y<e.y)&&(e=n),n=n.next;while(n!==t);return e}function E(t,n,e,r,i,x,l,o){return(i-l)*(n-o)>=(t-l)*(x-o)&&(t-l)*(r-o)>=(e-l)*(n-o)&&(e-l)*(x-o)>=(i-l)*(r-o)}function vt(t,n){let e=a(t,n)&&p(t.prev,t,t.next)>0&&p(n.prev,n,n.next)>0;return t.next.i!==n.i&&(e||H(t,n)&&H(n,t)&&(p(t.prev,t,n.prev)!==0||p(t,n.prev,n)!==0))&&!gt(t,n)&&(e||wt(t,n))}function p(t,n,e){return(n.y-t.y)*(e.x-n.x)-(n.x-t.x)*(e.y-n.y)}function a(t,n){return t.x===n.x&&t.y===n.y}function W(t,n,e,r,i=!0){let x=p(t,n,e),l=p(t,n,r),o=p(e,r,t),f=p(e,r,n);return(x>0&&l<0||x<0&&l>0)&&(o>0&&f<0||o<0&&f>0)?!0:i?!!(x===0&&U(t,e,n)||l===0&&U(t,r,n)||o===0&&U(e,t,r)||f===0&&U(e,n,r)):!1}function U(t,n,e){return n.x<=Math.max(t.x,e.x)&&n.x>=Math.min(t.x,e.x)&&n.y<=Math.max(t.y,e.y)&&n.y>=Math.min(t.y,e.y)}function gt(t,n){let e=Math.min(t.x,n.x),r=Math.max(t.x,n.x),i=Math.min(t.y,n.y),x=Math.max(t.y,n.y),l=t;do{let o=l.next;if(l.x>r&&o.x>r||l.x<e&&o.x<e||l.y>x&&o.y>x||l.y<i&&o.y<i){l=o;continue}if(l.i!==t.i&&o.i!==t.i&&l.i!==n.i&&o.i!==n.i&&W(l,o,t,n))return!0;l=o}while(l!==t);return!1}function H(t,n){return p(t.prev,t,t.next)<0?p(t,n,t.next)>=0&&p(t,t.prev,n)>=0:p(t,n,t.prev)<0||p(t,t.next,n)<0}function wt(t,n){let e=t,r=!1,i=(t.x+n.x)/2,x=(t.y+n.y)/2;do{let l=e.next;e.y>x!=l.y>x&&i<(l.x-e.x)*(x-e.y)/(l.y-e.y)+e.x&&(r=!r),e=l}while(e!==t);return r}function $(t,n){let e=_(t.i,t.x,t.y),r=_(n.i,n.x,n.y),i=t.next,x=n.prev;return t.next=n,n.prev=t,e.next=i,i.prev=e,r.next=e,e.prev=r,x.next=r,r.prev=x,r}function V(t,n,e,r){let i=_(t,n,e);return r?(i.next=r.next,i.prev=r,r.next.prev=i,r.next=i):(i.prev=i,i.next=i),i}function L(t){t.next.prev=t.prev,t.prev.next=t.next,t.prevZ&&(t.prevZ.nextZ=t.nextZ),t.nextZ&&(t.nextZ.prevZ=t.prevZ),O&&ct(t.prev,t.next)}function _(t,n,e){return{i:t,x:n,y:e,prev:null,next:null,z:0,prevZ:null,nextZ:null}}function Mt(t,n,e,r){let i=0;for(let x=n,l=e-r;x<e;x+=r)i+=(t[l]-t[x])*(t[x+1]+t[l+1]),l=x;return i}return D;})()`;

  function lettersHook(earcut) {
    if (window.__rkLetters) return window.__rkLetters;
    var W = window, D = document, scenes = [], shots = [], charOn = new WeakMap(), kept = new WeakMap(), read = new WeakMap();

    /* ---------- finding the scenes ---------- */
    var bus = W.__THREE_DEVTOOLS__;
    if (!bus) { bus = new EventTarget(); try { W.__THREE_DEVTOOLS__ = bus; } catch (e) {} }
    bus.addEventListener('observe', function (e) {
      var o = e.detail; if (!o) return;
      if (o.isScene) { scenes.push(o); if (scenes.length > 40) scenes.shift(); return; }
      // a renderer: note which camera draws each scene. Its render() is set up later in its constructor.
      Promise.resolve().then(function () {
        var real = o.render; if (typeof real !== 'function' || real.__rk) return;
        o.render = function (scene, camera) {
          if (scene && scene.isScene && camera && !(o.getRenderTarget && o.getRenderTarget() && scene.__rkShot)) scene.__rkShot = { cam: camera, el: o.domElement };
          return real.apply(this, arguments);
        };
        o.render.__rk = 1;
      });
    });

    /* ---------- a letter drawn alone on a canvas ---------- */
    var C = W.CanvasRenderingContext2D;
    ['fillText', 'strokeText'].forEach(function (m) {
      var real = C.prototype[m];
      C.prototype[m] = function (t) {
        var c = this.canvas, one = Array.from(String(t).trim()).length === 1, s = c && charOn.get(c);
        if (c && !this.__rkOwn && (one || s)) {
          if (!s && c.width * c.height <= 1048576) {
            s = { ch: String(t).trim(), draws: [], under: null };
            try { s.under = D.createElement('canvas'); s.under.width = c.width; s.under.height = c.height; var u = s.under.getContext('2d'); u.drawImage(c, 0, 0); } catch (e) {}
            charOn.set(c, s);
          }
          if (s && (String(t).trim() !== s.ch || s.draws.length > 6)) s.ch = '';   // several letters on one canvas: a sheet, not a letter
          else if (s) s.draws.push({ m: m, a: [].slice.call(arguments, 1), t: this.getTransform(), s: ['font', 'fillStyle', 'strokeStyle', 'lineWidth', 'lineJoin', 'textAlign', 'textBaseline', 'globalAlpha', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'letterSpacing', 'filter'].map(function (k) { return [k, this[k]]; }, this) });
        }
        return real.apply(this, arguments);
      };
    });
    function drawLetter(from, ch, look) {
      var c = D.createElement('canvas'), q; c.width = from.under.width; c.height = from.under.height; q = c.getContext('2d'); q.__rkOwn = 1;
      q.drawImage(from.under, 0, 0);
      if (ch) from.draws.forEach(function (d) {
        d.s.forEach(function (p) { if (p[1] != null) q[p[0]] = p[1]; }); q.font = restyle(q.font, look); q.setTransform(d.t); q[d.m].apply(q, [ch].concat(d.a));
      });
      return c;
    }
    // look: { font, weight } on a CSS font string
    function restyle(font, look) {
      if (!look || !look.font && !look.weight) return font;
      var m = /^(.*?)(\d*\.?\d+px(?:\/\S+)?)\s+(.*)$/.exec(font); if (!m) return font;
      var pre = m[1]; if (look.weight) pre = pre.replace(/\b(bold|bolder|lighter|[1-9]00)\b/g, '').trim() + ' ' + look.weight + ' ';
      return pre + m[2] + ' ' + (look.font || m[3]);
    }

    /* ---------- outlines of a letter, traced from a canvas ---------- */
    var PX = 160, traced = {}, pad = D.createElement('canvas'), pq;
    function pen() { if (!pq) { pad.width = PX * 2.4; pad.height = PX * 2; pq = pad.getContext('2d', { willReadFrequently: true }); pq.__rkOwn = 1; } return pq; }
    // → { loops: [[x, y]…] in units of the font size, y up from the baseline, box, adv }
    function trace(ch, font) {
      var key = font + '|' + ch; if (traced[key]) return traced[key];
      var q = pen(), w = pad.width, h = pad.height, ox = PX * .5, oy = PX * 1.4;
      q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, w, h); q.fillStyle = '#000'; q.textAlign = 'left'; q.textBaseline = 'alphabetic'; q.font = font.replace('$', PX + 'px'); q.fillText(ch, ox, oy);
      var data = q.getImageData(0, 0, w, h).data, adv = q.measureText(ch).width, at = function (x, y) { return x < 0 || y < 0 || x >= w || y >= h ? 0 : data[(y * w + x) * 4 + 3]; };
      // marching squares: a point on each cell edge where the ink starts, joined with ink on the left
      var next = new Map(), pt = function (x1, y1, x2, y2) { var a = at(x1, y1), b = at(x2, y2), t = (127.5 - a) / (b - a); return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]; };
      var put = function (k1, p, k2) { next.set(k1, [p, k2]); };
      for (var y = 0; y < h - 1; y++) for (var x = 0; x < w - 1; x++) {
        var tl = at(x, y) > 127, tr = at(x + 1, y) > 127, br = at(x + 1, y + 1) > 127, bl = at(x, y + 1) > 127, n = tl * 8 + tr * 4 + br * 2 + bl * 1;
        if (!n || n === 15) continue;
        var T = 'h' + x + ',' + y, B = 'h' + x + ',' + (y + 1), L = 'v' + x + ',' + y, R = 'v' + (x + 1) + ',' + y;
        var P = { T: pt.bind(0, x, y, x + 1, y), B: pt.bind(0, x, y + 1, x + 1, y + 1), L: pt.bind(0, x, y, x, y + 1), R: pt.bind(0, x + 1, y, x + 1, y + 1) }, N = { T: T, B: B, L: L, R: R };
        var go = { 1: ['LB'], 2: ['BR'], 3: ['LR'], 4: ['RT'], 5: ['LT', 'RB'], 6: ['BT'], 7: ['LT'], 8: ['TL'], 9: ['TB'], 10: ['TR', 'BL'], 11: ['TR'], 12: ['RL'], 13: ['RB'], 14: ['BL'] }[n];
        go.forEach(function (g) { put(N[g[0]], P[g[0]](), N[g[1]]); });
      }
      var loops = [];
      while (next.size) {
        var k = next.keys().next().value, loop = [];
        while (next.has(k)) { var e = next.get(k); next.delete(k); loop.push([(e[0][0] - ox) / PX, (oy - e[0][1]) / PX]); k = e[1]; }
        loop = simplify(loop, .0035); if (loop.length > 2 && Math.abs(area(loop)) > .0004) loops.push(loop);
      }
      var b = box2([].concat.apply([], loops));
      return traced[key] = { loops: loops, box: b, adv: adv / PX };
    }
    function area(l) { var s = 0; for (var i = 0, j = l.length - 1; i < l.length; j = i++) s += (l[j][0] - l[i][0]) * (l[j][1] + l[i][1]); return s / 2; }
    function box2(p) { var b = [1e9, 1e9, -1e9, -1e9]; p.forEach(function (q) { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); }); return b; }
    function simplify(l, tol) {
      if (l.length < 4) return l;
      // split at the two points furthest apart, then drop what lies on the line between kept points
      var far = 0, best = 0; l.forEach(function (p, i) { var d = Math.hypot(p[0] - l[0][0], p[1] - l[0][1]); if (d > best) { best = d; far = i; } });
      var rdp = function (a) {
        if (a.length < 3) return a;
        var A = a[0], Z = a[a.length - 1], dx = Z[0] - A[0], dy = Z[1] - A[1], len = Math.hypot(dx, dy) || 1e-9, m = 0, mi = 0;
        for (var i = 1; i < a.length - 1; i++) { var d = Math.abs((a[i][0] - A[0]) * dy - (a[i][1] - A[1]) * dx) / len; if (d > m) { m = d; mi = i; } }
        return m <= tol ? [A, Z] : rdp(a.slice(0, mi + 1)).slice(0, -1).concat(rdp(a.slice(mi)));
      };
      return rdp(l.slice(0, far + 1)).slice(0, -1).concat(rdp(l.slice(far).concat([l[0]])).slice(0, -1));
    }
    function inside(p, l) { var c = false; for (var i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; }

    /* ---------- reading a shape: which letter is this? ---------- */
    var SIDE = 28, tpl = null, FONTS = ['700 $ Arial, "Liberation Sans", sans-serif', '400 $ Arial, "Liberation Sans", sans-serif', '700 $ Georgia, "DejaVu Serif", serif', '400 $ "Times New Roman", "Liberation Serif", serif', '700 $ "Courier New", "Liberation Mono", monospace', '400 $ Impact, "Arial Black", sans-serif'];
    var ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789&?', BARS = /[Il1|i]/;
    function grid(fill) { var q = pen(); q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, SIDE, SIDE); q.fillStyle = '#000'; q.beginPath(); fill(q); var d = q.getImageData(0, 0, SIDE, SIDE).data, out = new Uint8Array(SIDE * SIDE); for (var i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] > 110 ? 1 : 0; return out; }
    function templates() {
      if (tpl) return tpl; tpl = [];
      FONTS.forEach(function (f) { Array.from(ALL).forEach(function (ch) {
        var t = trace(ch, f), b = t.box, w = b[2] - b[0], h = b[3] - b[1]; if (!(w > 0 && h > 0)) return;
        tpl.push({ ch: ch, font: f, ar: w / h, g: grid(function (q) { t.loops.forEach(function (l) { l.forEach(function (p, i) { q[i ? 'lineTo' : 'moveTo']((p[0] - b[0]) / w * SIDE, (b[3] - p[1]) / h * SIDE); }); q.closePath(); }); q.fill('evenodd'); }) });
      }); });
      return tpl;
    }
    function bounds(geo) {
      var p = geo.attributes.position, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (var i = 0; i < p.count; i++) { var v = [p.getX(i), p.getY(i), p.getZ(i)]; for (var k = 0; k < 3; k++) { if (v[k] < b[k]) b[k] = v[k]; if (v[k] > b[k + 3]) b[k + 3] = v[k]; } }
      return b;
    }
    // flat: which way the letter faces. 'z' stands up facing z; 'y' lies flat facing up
    function facing(b) { var x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return y < x * .6 && y < z * .6 ? 'y' : 'z'; }
    function readShape(geo) {
      if (read.has(geo)) return read.get(geo);
      var p = geo.attributes.position, idx = geo.index, r = null; read.set(geo, null);
      if (!p || p.count < 4 || p.count > 60000 || !p.getX) return null;
      var b = bounds(geo), f = facing(b), w = b[3] - b[0], h = f === 'z' ? b[4] - b[1] : b[5] - b[2]; if (!(w > 0 && h > 0)) return null;
      var tris = 0, n = idx ? idx.count : p.count, g = grid(function (q) {
        for (var i = 0; i < n; i += 3) {
          var T3 = []; for (var k = 0; k < 3; k++) { var j = idx ? idx.getX(i + k) : i + k; T3.push([(p.getX(j) - b[0]) / w * SIDE, f === 'z' ? (b[4] - p.getY(j)) / h * SIDE : (p.getZ(j) - b[2]) / h * SIDE]); }
          var A = T3[0], B = T3[1], Z = T3[2], turn = (B[0] - A[0]) * (Z[1] - A[1]) - (B[1] - A[1]) * (Z[0] - A[0]); if (Math.abs(turn) < 1e-4) continue;
          if (turn < 0) { B = T3[2]; Z = T3[1]; }   // all wound one way, so the front and the back add up instead of cancelling out
          q.moveTo(A[0], A[1]); q.lineTo(B[0], B[1]); q.lineTo(Z[0], Z[1]); q.closePath(); if (++tris % 400 === 0) { q.fill('nonzero'); q.beginPath(); }
        }
        q.fill('nonzero');
      });
      var on = 0; g.forEach(function (v) { on += v; });
      var bar = on > SIDE * SIDE * .93, best = { s: 0 }, ar = w / h;
      if (bar) best = { s: ar < .5 ? .8 : 0, ch: 'I', font: FONTS[0] };
      else templates().forEach(function (t) {
        if (BARS.test(t.ch) && t.ar < .4) return;
        var a = 0, u = 0; for (var i = 0; i < g.length; i++) { a += g[i] & t.g[i]; u += g[i] | t.g[i]; }
        var s = a / u - .25 * Math.abs(Math.log(ar / t.ar)); if (s > best.s) best = { s: s, ch: t.ch, font: t.font };
      });
      r = { ch: best.ch, s: best.s, font: best.font, bar: bar, b: b, f: f, h: h };
      read.set(geo, r); return r;
    }

    /* ---------- pieces, and the words they make ---------- */
    var mats = function (o) { return [].concat(o.material || []); };
    function picture(o) {   // the canvas picture on a piece: { mat, key, tex, canvas }
      var out = null;
      mats(o).forEach(function (m) {
        if (out || !m) return;
        var look = function (t, key, on) { var im = t && t.isTexture && (t.source ? t.source.data : t.image); if (!out && im && charOn.get(im) && charOn.get(im).ch) out = { mat: m, key: key, uni: on, tex: t, canvas: im }; };
        ['map', 'alphaMap', 'emissiveMap'].forEach(function (k) { look(m[k], k, false); });
        if (m.uniforms) Object.keys(m.uniforms).forEach(function (k) { look(m.uniforms[k] && m.uniforms[k].value, k, true); });
      });
      return out;
    }
    function piece(o) {
      if (kept.has(o)) return kept.get(o);
      if (o.userData && o.userData.rkExtra || !o.visible) return null;
      if (typeof o.text === 'string' && o.text.trim() && (o.isMesh || o.isSprite)) return { o: o, kind: 'text', ch: o.text };
      if (!(o.isMesh || o.isSprite) || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry) return null;
      var pic = picture(o); if (pic) return { o: o, kind: 'canvas', ch: charOn.get(pic.canvas).ch, pic: pic };
      if (o.isSprite || /^(Plane|Sphere|Torus|Icosahedron|Circle|Ring|Cylinder)/.test(o.geometry.type) || !o.geometry.attributes || !o.geometry.attributes.position) return null;
      return { o: o, kind: 'shape', geo: o.geometry };
    }
    var meshes = function (o) { var n = 0; o.traverse(function (c) { if ((c.isMesh || c.isSprite || typeof c.text === 'string') && !(c.userData && c.userData.rkExtra)) n++; }); return n; };
    function pathOf(o, scene) { var p = []; for (var n = o; n && n !== scene && n.parent; n = n.parent) p.unshift(n.parent.children.indexOf(n)); return p.join('.'); }
    var cache = { at: 0, words: [] };
    function words() {
      if (performance.now() - cache.at < 400) return cache.words;
      var out = [];
      scenes.forEach(function (scene, si) {
        var groups = new Map(), seen = 0;
        scene.traverse(function (o) {
          if (++seen > 6000) return;
          var p = piece(o); if (!p) return;
          var u = o; while (u.parent && u.parent !== scene && meshes(u.parent) === 1) u = u.parent;   // a letter often sits in a group of its own
          p.unit = u; if (!u.parent) return;
          var key = u.parent.uuid + p.kind, g = groups.get(key); if (!g) groups.set(key, g = { parent: u.parent, kind: p.kind, list: [] });
          g.list.push(p);
        });
        groups.forEach(function (g) {
          if (g.list.length > 120) return;
          if (g.kind === 'text') g.list.filter(function (p) { return Array.from(p.ch).length > 1; }).forEach(function (p) { add(scene, si, g.parent, [p], p.ch, 'text'); });
          var l = g.kind === 'text' ? g.list.filter(function (p) { return Array.from(p.ch).length === 1; }) : g.list;
          if (l.length < 2) return;
          if (g.kind === 'shape') {
            l.forEach(function (p) { p.r = readShape(p.geo); });
            l = l.filter(function (p) { return p.r && p.r.s > .5; });
            var good = {}, n = 0; l.forEach(function (p) { if (!p.r.bar && p.r.s >= .72) { n++; good[p.r.ch.toUpperCase()] = 1; } });
            if (l.length < 2 || n < Math.max(2, l.length * .6) || Object.keys(good).length < 2) return;
            var top = Math.max.apply(0, l.map(function (p) { return p.r.h * p.o.scale.y; }));
            l.forEach(function (p) { var same = /[cosvwxzupCOSVWXZUP]/.test(p.r.ch), tall = p.r.h * p.o.scale.y > top * .86; p.ch = same ? (tall ? p.r.ch.toUpperCase() : p.r.ch.toLowerCase()) : p.r.ch; });
          }
          // the order they were added is the order they're read; a jump back to the left starts a new line, a wide gap is a space
          var s = '', prev = null, gaps = l.map(function (p, i) { return i ? p.unit.position.x - l[i - 1].unit.position.x : 0; }).slice(1).filter(function (d) { return d > 0; }).sort(function (a, b) { return a - b; }), mid = gaps[gaps.length >> 1] || 0;
          l.forEach(function (p) { var d = prev ? p.unit.position.x - prev.unit.position.x : 0; p.gap = !!prev && (d < 0 || mid > 0 && d > mid * 1.75); s += (p.gap ? ' ' : '') + p.ch; prev = p; });
          add(scene, si, g.parent, l, s, g.kind);
        });
      });
      function add(scene, si, parent, list, was, kind) { out.push({ at: si + ':' + pathOf(parent, scene) + ':' + kind + (kind === 'text' && list.length === 1 ? pathOf(list[0].o, scene) : ''), was: was, n: list.length, kind: kind, list: list, parent: parent, scene: scene }); }
      cache = { at: performance.now(), words: out }; return out;
    }

    /* ---------- changing a word ---------- */
    var up = function (geo) { for (var p = geo; p; p = Object.getPrototypeOf(p)) if (Object.prototype.hasOwnProperty.call(p, 'setAttribute')) return p.constructor; };
    function attrClass(geo) {
      var a = Object.keys(geo.attributes).map(function (k) { return geo.attributes[k]; }).concat(geo.index || []).filter(function (x) { return x && x.isBufferAttribute; })[0];
      for (var p = a; p; p = Object.getPrototypeOf(p)) if (Object.prototype.hasOwnProperty.call(p, 'setXYZ')) return p.constructor;
      return null;
    }
    // a solid letter. pen: where its baseline starts; s: size of the font; z: [back, front]; f: facing
    function solid(geo, g, pen, s, z, f, parts) {
      var A = attrClass(geo), G = up(geo); if (!A || !G) return null;
      var pos = [], nor = [], uv = [], b = g.box, W2 = b[2] - b[0] || 1, H2 = b[3] - b[1] || 1, caps = 0;
      var v = function (p, d, n) { var x = pen[0] + p[0] * s, y = pen[1] + p[1] * s; if (f === 'z') { pos.push(x, y, d); nor.push(n[0], n[1], n[2]); } else { pos.push(x, d, -y); nor.push(n[0], n[2], -n[1]); } uv.push((p[0] - b[0]) / W2, (p[1] - b[1]) / H2); };
      var outer = g.loops.filter(function (l) { return !(g.loops.filter(function (m) { return m !== l && inside(l[0], m); }).length % 2); });
      outer.forEach(function (o) {
        var holes = g.loops.filter(function (l) { return outer.indexOf(l) < 0 && inside(l[0], o); }), flat = [], at = [], pts = o.slice();
        holes.forEach(function (h) { at.push(pts.length); pts = pts.concat(h); }); pts.forEach(function (p) { flat.push(p[0], p[1]); });
        var t = earcut(flat, at, 2);
        for (var i = 0; i < t.length; i += 3) {
          var a = pts[t[i]], c = pts[t[i + 1]], d = pts[t[i + 2]], ccw = (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]) > 0; if (!ccw) { var x = c; c = d; d = x; }
          [a, c, d].forEach(function (p) { v(p, z[1], [0, 0, 1]); });
          if (z[1] - z[0] > 1e-6) [a, d, c].forEach(function (p) { v(p, z[0], [0, 0, -1]); });
        }
      });
      caps = pos.length / 3;
      if (z[1] - z[0] > 1e-6) g.loops.forEach(function (l) {
        var hole = outer.indexOf(l) < 0, r = area(l) > 0 === hole ? l.slice().reverse() : l, n = r.length, dir = r.map(function (p, i) { var q = r[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], k = Math.hypot(dx, dy) || 1; return [dy / k, -dx / k]; });
        var soft = function (i, j) { var a = dir[i], c = dir[j]; if (a[0] * c[0] + a[1] * c[1] < .8) return a; var x = a[0] + c[0], y = a[1] + c[1], k = Math.hypot(x, y); return [x / k, y / k]; };
        r.forEach(function (p, i) { var q = r[(i + 1) % n], a = soft(i, (i + n - 1) % n).concat(0), c = soft(i, (i + 1) % n).concat(0); v(p, z[0], a); v(q, z[0], c); v(q, z[1], c); v(p, z[0], a); v(q, z[1], c); v(p, z[1], a); });
      });
      var out = new G(); out.setAttribute('position', new A(new Float32Array(pos), 3)); out.setAttribute('normal', new A(new Float32Array(nor), 3)); out.setAttribute('uv', new A(new Float32Array(uv), 2));
      Object.keys(geo.attributes).forEach(function (k) { if (out.attributes[k]) return; var a = geo.attributes[k], arr = new Float32Array(pos.length / 3 * a.itemSize); if (/color/i.test(k)) for (var i = 0; i < arr.length; i++) arr[i] = [a.getX(0), a.getY(0), a.getZ(0), 1][i % a.itemSize]; out.setAttribute(k, new A(arr, a.itemSize)); });
      if (parts) { out.addGroup(0, caps, 0); if (pos.length / 3 > caps) out.addGroup(caps, pos.length / 3 - caps, 1); }
      return out;
    }
    function nothing(geo) { var A = attrClass(geo), G = up(geo), o = new G(); o.setAttribute('position', new A(new Float32Array(9), 3)); o.setAttribute('normal', new A(new Float32Array(9), 3)); o.setAttribute('uv', new A(new Float32Array(6), 2)); return o; }
    var median = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };

    // where each letter's pen starts, from the word's own pieces. Measured once, before anything is changed.
    function measure(w) {
      var l = w.list, m = {}, refs = l.map(function (p) { return trace(p.ch, p.r.font); }), s = l.map(function (p, i) { return p.r.h / (refs[i].box[3] - refs[i].box[1]); });
      var strong = l.map(function (p, i) { return p.r.bar ? null : s[i]; }).filter(Boolean);
      m.size = median(strong.length ? strong : s);
      m.votes = {}; l.forEach(function (p) { if (!p.r.bar) m.votes[p.r.font] = (m.votes[p.r.font] || 0) + p.r.s; });
      m.font = Object.keys(m.votes).sort(function (a, b) { return m.votes[b] - m.votes[a]; })[0] || FONTS[0];
      m.pens = l.map(function (p, i) { var b = p.r.b, bottom = p.r.f === 'z' ? b[1] : -b[5]; return [b[0] - refs[i].box[0] * m.size, bottom - refs[i].box[1] * m.size]; });
      m.x = l.map(function (p, i) { return p.unit.position.x + m.pens[i][0] * p.o.scale.x; });
      m.adv = l.map(function (p, i) { return refs[i].adv * m.size * p.o.scale.x; });
      var extra = []; for (var i = 1; i < l.length; i++) if (!l[i].gap) extra.push(m.x[i] - m.x[i - 1] - m.adv[i - 1]);
      m.track = extra.length ? median(extra) : 0;
      return m;
    }
    function keep(w) {
      if (w.kept) return; w.kept = 1;
      if (w.kind === 'shape') w.m = measure(w); else if (w.kind === 'canvas') { var g = []; w.list.forEach(function (p, i) { if (i && !p.gap) g.push(p.unit.position.x - w.list[i - 1].unit.position.x); }); w.step = g.length ? median(g) : 1; w.xs = w.list.map(function (p) { return p.unit.position.x; }); }
      w.list.forEach(function (p) { p.word = w; p.geo0 = p.o.geometry; p.mat0 = p.o.material; p.extras = []; kept.set(p.o, p); });
    }
    var applied = new Map();
    // set the word at w to `now`, with a look: { font, weight, size }
    function put(w, now, look) {
      var first = w.list[0], old = kept.get(first.o); if (old && old.word) w = old.word; keep(w); look = look || {};
      var sig = JSON.stringify([now, look]); w.now = now; w.look = look;
      var chars = Array.from(String(now).replace(/\s+/g, ' ')), solids = chars.filter(function (c) { return c !== ' '; }), l = w.list, last = l[l.length - 1], k = +look.size || 1;
      if (w.sig === sig && l.every(function (p) { return p.kind === 'text' ? p.o.text === p.set : p.o.geometry === p.set && (p.kind !== 'canvas' || p.o.material === p.setMat); })) return;
      l.forEach(function (p) { p.extras.forEach(function (x) { if (x.parent) x.parent.remove(x); }); p.extras = []; });
      if (w.kind === 'text') {
        if (l.length === 1) set(l[0], now); else l.forEach(function (p, i) { set(p, i < l.length - 1 ? solids[i] || '' : solids.slice(i).join('')); });
        function set(p, t) { if (p.size0 == null) p.size0 = p.o.fontSize; p.o.text = p.set = t; if (k !== 1 && p.size0) p.o.fontSize = p.size0 * k; if (p.o.sync) try { p.o.sync(); } catch (e) {} }
      } else if (w.kind === 'canvas') {
        var same = now === w.was && !look.font && !look.weight, dress = function (o, p, ch) {
          var tex = p.pic.tex.clone(), cv = drawLetter(charOn.get(p.pic.canvas), ch, look); if (tex.source) tex.source = new p.pic.tex.source.constructor(cv); else tex.image = cv; tex.needsUpdate = true;
          var one = function (m) { if (m !== p.pic.mat) return m; var c = m.clone(); if (p.pic.uni) { c.uniforms = Object.assign({}, m.uniforms); c.uniforms[p.pic.key] = { value: tex }; } else c[p.pic.key] = tex; c.needsUpdate = true; return c; };
          o.material = Array.isArray(p.mat0) ? p.mat0.map(one) : one(p.mat0);
        };
        // each letter keeps its piece; its picture shifts within it so the new word is spaced evenly about the old one's middle
        var slots = [], step = w.step * k, mid = (w.xs[0] + w.xs[w.xs.length - 1]) / 2;
        chars.forEach(function (c, i) { if (c !== ' ') slots.push([c, mid + (i - (chars.length - 1) / 2) * step]); });
        var move = function (p, dx) { var g = p.geo0.clone(); if (k !== 1) g.scale(k, k, 1); g.translate(dx, 0, 0); return g; };
        l.forEach(function (p, i) {
          var s = slots[i], sc = p.o.scale.x || 1;
          if (same) { p.o.material = p.mat0; p.o.geometry = p.geo0; if (k !== 1) p.o.geometry = move(p, (s[1] - w.xs[i]) / sc); }
          else if (s) { dress(p.o, p, s[0]); p.o.geometry = move(p, (s[1] - w.xs[i]) / sc); }
          else { dress(p.o, p, ''); p.o.geometry = nothing(p.geo0); }
          p.set = p.o.geometry; p.setMat = p.o.material;
        });
        slots.slice(l.length).forEach(function (s) { var x = last.o.clone(false); x.position.set(0, 0, 0); x.rotation.set(0, 0, 0); x.scale.set(1, 1, 1); x.geometry = move(last, (s[1] - w.xs[l.length - 1]) / (last.o.scale.x || 1)); extra(x); dress(x, last, s[0]); });
      } else {
        var m = w.m, font = m.font, fam = look.font, wt = look.weight;
        if (fam || wt) font = (wt || /^\d+/.exec(font)[0]) + ' $ ' + (fam || font.replace(/^\d+ \$ /, ''));
        var sz = m.size * k, cap = trace('H', m.font).box[3] / (trace('H', font).box[3] || 1); sz *= cap;   // the new typeface's capitals as tall as the old ones
        var sx = last.o.scale.x || 1, x0 = m.x[0], end0 = m.x[m.x.length - 1] + m.adv[m.adv.length - 1], len = 0, at = [];
        chars.forEach(function (c) { if (c !== ' ') at.push([c, len]); len += (c === ' ' ? sz * .3 : trace(c, font).adv * sz) * sx + m.track * k; }); len -= m.track * k;
        var unchanged = now === w.was && !fam && !wt && k === 1, start = (x0 + end0 - len) / 2;   // grows from the middle
        l.forEach(function (p, i) {
          var a = at[i], g;
          if (unchanged) g = p.geo0;
          else if (!a) g = nothing(p.geo0);
          else {
            var b = p.r.b, z = p.r.f === 'z' ? [b[2], b[5]] : [b[1], b[4]];
            g = solid(p.geo0, trace(a[0], font), [m.pens[i][0] + (start + a[1] - m.x[i]) / (p.o.scale.x || 1), m.pens[i][1]], sz, z, p.r.f, Array.isArray(p.mat0) || p.geo0.groups && p.geo0.groups.length > 1) || p.geo0;
          }
          p.o.geometry = p.set = g;
        });
        at.slice(l.length).forEach(function (a) {
          var i = l.length - 1, b = last.r.b, z = last.r.f === 'z' ? [b[2], b[5]] : [b[1], b[4]], x = last.o.clone(false); x.position.set(0, 0, 0); x.rotation.set(0, 0, 0); x.scale.set(1, 1, 1);
          x.geometry = solid(last.geo0, trace(a[0], font), [m.pens[i][0] + (start + a[1] - m.x[i]) / sx, m.pens[i][1]], sz, z, last.r.f, Array.isArray(last.mat0)) || nothing(last.geo0); extra(x);
        });
      }
      function extra(x) { x.userData = { rkExtra: 1 }; last.o.add(x); last.extras.push(x); }
      w.sig = sig;
    }

    /* ---------- a word at a point of the window ---------- */
    function mul(m, v) { var e = m.elements, w = e[3] * v[0] + e[7] * v[1] + e[11] * v[2] + e[15] * v[3]; return [e[0] * v[0] + e[4] * v[1] + e[8] * v[2] + e[12] * v[3], e[1] * v[0] + e[5] * v[1] + e[9] * v[2] + e[13] * v[3], e[2] * v[0] + e[6] * v[1] + e[10] * v[2] + e[14] * v[3], w]; }
    function where(p, scene) {   // a piece's box in the window
      var s = scene.__rkShot; if (!s || !s.el || !s.el.getBoundingClientRect) return null;
      for (var n = p.o; n; n = n.parent) if (!n.visible) return null;
      var g = p.o.geometry || p.geo0, b; if (!g || !g.attributes || !g.attributes.position) return null;
      b = g.__rkBox || (g.__rkBox = bounds(g)); var r = s.el.getBoundingClientRect(), out = [1e9, 1e9, -1e9, -1e9]; if (!r.width) return null;
      for (var i = 0; i < 8; i++) { var v = mul(s.cam.projectionMatrix, mul(s.cam.matrixWorldInverse, mul(p.o.matrixWorld, [b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2], 1]))); if (v[3] <= 0) return null; var x = r.left + (v[0] / v[3] + 1) / 2 * r.width, y = r.top + (1 - v[1] / v[3]) / 2 * r.height; out = [Math.min(out[0], x), Math.min(out[1], y), Math.max(out[2], x), Math.max(out[3], y)]; }
      return out;
    }
    function boxOf(w) { var b = null; w.list.forEach(function (p) { var q = where(p, w.scene); if (q && q[2] - q[0] > .5) b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q; }); return b; }
    var real = function (w) { var k = kept.get(w.list[0].o); return k && k.word || w; };
    // a shape can be read a little differently next time; another word altogether is not the one that was changed
    var alike = function (a, b) { var n = 0; a = a.toUpperCase(); b = b.toUpperCase(); for (var i = 0; i < b.length; i++) if (a[i] === b[i]) n++; return n >= b.length * .6; };
    function find(e) {
      var ws = words().map(real), hit = ws.filter(function (w) { return w.was === e.was; });
      return hit.filter(function (w) { return w.at === e.at; })[0] || hit[0] || ws.filter(function (w) { return w.at === e.at && w.n === e.n && alike(w.was, e.was); })[0];
    }
    var want = [], look = {}, lookOf = function (w) { var s = w.scene.__rkShot, f = L.lookFor; return f ? f(s && s.el) || {} : look; };
    function tick() {
      if (!want.length && !Object.keys(look).length && !applied.size) return;
      var ws; try { ws = words().map(real); } catch (e) { return; }
      var done = new Set();
      want.forEach(function (e) { var w = find(e); if (!w) return; done.add(w); applied.set(w, 1); try { put(w, e.now, lookOf(w)); } catch (err) { console.warn('[reskin] letters', err); } });
      ws.forEach(function (w) { if (done.has(w)) return; var look = lookOf(w), plain = !look.font && !look.weight && (!look.size || look.size === 1); if (plain && !w.kept) return; applied.set(w, 1); try { put(w, w.was, look); } catch (err) { console.warn('[reskin] letters', err); } });
    }
    // a page may still be flying its letters in: wait for the first word to stand in the same place twice
    var lastX = '', calm = function () { var s = ''; try { s = words().map(function (w) { return w.list.map(function (p) { return Math.round(p.unit.position.x * 50); }).join(); }).join(';'); } catch (e) {} var ok = s && s === lastX; lastX = s; return ok; }, tries = 0, ready = false;
    var timer = setInterval(function () { if (!want.length && !Object.keys(look).length) return; if (!ready) ready = calm() || ++tries > 12; if (ready) tick(); }, 500);
    var L = W.__rkLetters = {
      set: function (e) { want = want.filter(function (x) { return !(x.at === e.at && x.was === e.was); }).concat(e); ready = ready || calm() || calm(); cache.at = 0; tick(); },
      look: function (l) { look = l || {}; if (ready) tick(); },
      list: function () { return words().map(real).map(function (w) { return { was: w.was, now: w.now == null ? w.was : w.now, at: w.at, n: w.n }; }); },
      pick: function (x, y) { var hit = null; words().map(real).forEach(function (w) { var b = boxOf(w); if (b && x >= b[0] - 4 && x <= b[2] + 4 && y >= b[1] - 4 && y <= b[3] + 4) { var a = (b[2] - b[0]) * (b[3] - b[1]); if (!hit || a < hit.a) hit = { a: a, w: w, b: b }; } }); return hit && { was: hit.w.was, now: hit.w.now == null ? hit.w.was : hit.w.now, at: hit.w.at, n: hit.w.n, box: hit.b }; },
      restyle: restyle,
      // a typeface arrived: shapes traced before it did are out of date
      fresh: function () { traced = {}; words().map(real).forEach(function (w) { w.sig = ''; }); if (ready) tick(); },
    };
    return L;
  }
  window.sceneLetters = { source: '(' + lettersHook + ')(' + EARCUT + ')' };
})();
