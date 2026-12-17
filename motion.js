// Full preview editor. Only plain data crosses the opaque frame boundary.
(() => {
  function apply(doc, edits) {
    for (const edit of edits) {
      const el = doc.querySelector(edit.path);
      if (!el) continue;
      if(edit.image && el.localName==='img'){
        el.removeAttribute('srcset');
        el.closest('picture')?.querySelectorAll('source').forEach(s=>s.removeAttribute('srcset'));
        el.src=edit.image;
        el.loading='eager';
        if(el.hasAttribute('data-src'))el.setAttribute('data-src',edit.image);
      }
      const { words, slot, css, effect } = edit;
      if (words != null && slot === -1 && el.localName === 'svg') {
        const box = el.viewBox.baseVal;
        let t = el.querySelector('[data-rk-mark]');
        if (!t) {
          for (const child of el.children) if (!['defs','style','title','desc'].includes(child.localName))
            child.style.setProperty('display','none','important');
          t = doc.createElementNS(el.namespaceURI, 'text');
          t.setAttribute('data-rk-mark','');
          el.append(t);
        }
        const attrs = { x:box.x + box.width/2, y:box.y + box.height*.84,
          'text-anchor':'middle', textLength:box.width*.97, lengthAdjust:'spacingAndGlyphs',
          fill:'currentColor', 'font-size':box.height*1.04, 'font-weight':900, 'font-family':'Arial, sans-serif' };
        for (const [k,v] of Object.entries(attrs)) t.setAttribute(k,v);
        t.textContent = words;
        el.setAttribute('aria-label', words);
      } else if (words != null) {
        const node = el.childNodes[slot];
        if (node?.nodeType === 3) node.data = words;
      }
      for (const [k,v] of Object.entries(css)) {
        const mark = el.querySelector(':scope > [data-rk-mark]');
        const target = mark && /^(font-|letter-spacing)/.test(k) ? mark : el;
        target.style.setProperty(k,v,'important');
      }
      // Script-created Web Animations do not inherit CSS animation timing.
      for(const a of el.getAnimations?.()||[]){
        if('animationName' in a || 'transitionProperty' in a)continue;
        const timing={};
        if(css['animation-duration'])timing.duration=parseFloat(css['animation-duration']);
        if(css['animation-delay'])timing.delay=parseFloat(css['animation-delay']);
        if(css['animation-timing-function'])timing.easing=css['animation-timing-function'];
        if(css['animation-iteration-count'])timing.iterations=css['animation-iteration-count']==='infinite'?Infinity:1;
        if(css.animation==='none')a.cancel();
        else if(Object.keys(timing).length)a.effect?.updateTiming(timing);
      }
      if (effect && !doc.querySelector('style[data-rk-effect='+effect+']')) {
        const style = doc.createElement('style');
        style.dataset.rkEffect=effect;
        style.textContent = '@keyframes rkEnter'+effect+'{from{opacity:0;'+
          ({Rise:'translate:0 32px',Zoom:'scale:.88',Reveal:'clip-path:inset(0 100% 0 0)',Fade:''})[effect]+
          '}} @media(prefers-reduced-motion:reduce){[data-rk-enter]{animation:none!important}}';
        doc.head.append(style);
      }
      if(effect){
        el.setAttribute('data-rk-enter','');
        el.style.setProperty('animation-name','rkEnter'+effect,'important');
        el.style.setProperty('animation-fill-mode','both','important');
      }
    }
  }

  function runtime(apply, edits) {
    const run = () => apply(document, edits);
    run();
    if (document.readyState !== 'complete') addEventListener('load',run,{once:true});
    // Frameworks can replace the original subtree during hydration.
    const watch = new MutationObserver(records => {
      if (!records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && !n.matches('style,[data-rk-mark]')))) return;
      for (const e of edits) {
        const el = document.querySelector(e.path);
        if (el && !seen.has(el)) { seen.add(el); apply(document, edits.filter(x => x.path === e.path)); }
      }
    });
    const seen = new WeakSet(edits.map(e=>document.querySelector(e.path)).filter(Boolean));
    watch.observe(document.body,{childList:true,subtree:true});
    setTimeout(()=>watch.disconnect(),10000);
  }
  // Site Saver's FORMAT reel stores two captions per slide in a base64 module.
  // Only replace the matched literal values. Never evaluate the imported JS here.
  function reel(html, changes=[], labels=[]) {
    if (!html.includes('win__reel')) return html;
    return html.replace(/data:text\/javascript;base64,([a-z0-9+/=]+)/gi,(url,b64)=>{
      let code;
      try { code=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(b64),c=>c.charCodeAt(0))); }
      catch{return url}
      if (!code.includes('win__reel')) return url;
      let dirty=false;
      const result=code.replace(/\{top:`([^`$]*)`,foot:`([^`$]*)`,shots:\[`([\w-]+)`,`([\w-]+)`\]\}/g,(match,a,b,l,r)=>{
        function value(key,original){
          const replacement=changes.findLast(x=>x.caption===key);
          labels.push([key,replacement?.words??original.replace(/\\u([0-9a-f]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))]);
          if(!replacement)return '`'+original+'`';
          dirty=true;
          // Encode every UTF-16 unit so even backticks and interpolation stay literal.
          return String.fromCharCode(96)+replacement.words.split('').map(c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).join('')+String.fromCharCode(96);
        }
        return '{top:'+value(l,a)+',foot:'+value(r,b)+',shots:[`'+l+'`,`'+r+'`]}';
      });
      if(!dirty)return url;
      const bytes=new TextEncoder().encode(result);
      let binary='';
      for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
      return 'data:text/javascript;base64,'+btoa(binary);
    });
  }

  // Adapter for Zero's bundled Three.js coin ring. Keep the site's geometry,
  // camera, scroll triggers and animation. Only replace a face's texture.
  function coinBridge(initial, editing){
    let ring,camera,Texture;
    const images=new Map(),versions=new Map();
    function replace(index,data){
      versions.set(index,data);
      const img=new Image();
      img.onload=()=>{
        if(versions.get(index)!==data)return;
        const surface=document.createElement('canvas');
        surface.width=surface.height=512;
        const c=surface.getContext('2d');
        c.fillStyle='white';c.fillRect(0,0,512,512);
        const scale=360/Math.max(img.width,img.height);
        const w=img.width*scale,h=img.height*scale;
        c.drawImage(img,(512-w)/2,(512-h)/2,w,h);
        images.set(index,surface);
        paint(index,surface);
      };
      img.src=data;
    }
    function paint(index,surface){
      const mesh=ring?._coinMeshes[index];
      if(!mesh)return;
      const face=mesh.material[1],tex=new Texture(surface);
      tex.colorSpace='srgb';
      if(face.map?.userData?.rkFace)face.map.dispose();
      tex.userData.rkFace=true;
      face.map=tex;
      face.needsUpdate=true;
    }
    for(const {coin,image} of initial)replace(coin,image);
    window.__rkCoinFrame=(next,cam,ctor)=>{
      camera=cam;Texture=ctor;
      if(next===ring)return;
      ring=next;
      images.forEach((surface,i)=>paint(i,surface));
    };
    if(!editing)return;
    function centers(){
      const canvas=document.getElementById('webgl');
      if(!canvas||!ring?.group.visible||!camera)return [];
      const box=canvas.getBoundingClientRect();
      return ring._coinMeshes.map((mesh,i)=>{
        const project=(x,z)=>{
          const v=mesh.position.clone().set(x,0,z).applyMatrix4(mesh.matrixWorld).project(camera);
          return [box.left+(1+v.x)*box.width/2,box.top+(1-v.y)*box.height/2,v.z];
        };
        const [x,y,z]=project(0,0);
        const dist=([a,b])=>Math.hypot(x-a,y-b);
        return {i,x,y,z,r:Math.max(dist(project(.03,0)),dist(project(0,.03)))};
      }).filter(p=>p.z>=-1&&p.z<=1&&p.r>3);
    }
    function hit(e){
      return centers().filter(p=>Math.hypot(p.x-e.clientX,p.y-e.clientY)<p.r+4).sort((a,b)=>a.z-b.z)[0];
    }
    const badge=document.createElement('div');
    badge.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #7954ff;border-radius:50%;display:none;color:white;font:bold 13px system-ui;text-shadow:0 1px 3px black';
    document.addEventListener('DOMContentLoaded',()=>document.body.append(badge));
    addEventListener('pointermove',e=>{
      const p=hit(e);
      badge.style.display=p?'block':'none';
      if(!p)return;
      badge.textContent='Logo '+(p.i+1);
      Object.assign(badge.style,{left:p.x-p.r+'px',top:p.y-p.r+'px',width:p.r*2+'px',height:p.r*2+'px'});
    },true);
    addEventListener('click',e=>{
      const p=hit(e);
      if(!p)return;
      e.preventDefault();e.stopImmediatePropagation();parent.postMessage({rkCoin:p.i},'*');
    },true);
    addEventListener('message',e=>{
      if(e.source===parent && e.data?.rkFace)replace(e.data.rkFace.coin,e.data.rkFace.image);
    });
  }
  function coins(html,edits,editing){
    if(!html.includes('shards-petals-coins.ktx2'))return html;
    const marker='i.coinRing.update(n,e._scrollVelocity)';
    let found=false;
    const result=html.replace(/data:text\/javascript;base64,([a-z0-9+/=]+)/gi,(url,b64)=>{
      if(b64.length<900000)return url;
      let binary;
      try{binary=atob(b64)}catch{return url}
      if(!binary.includes(marker)||!binary.includes('this._coinMeshes.push(o)')||!binary.includes('this.isCanvasTexture=!0'))return url;
      found=true;
      if(editing){
        // In the editor use the site's stage selector and position its own
        // scroll manager on the coin shot. Export keeps the normal intro.
        binary=binary.replace('p=JO||f&&f.stage||null','p="stage1"')
          .replace('lA.skipTo(p),Xk.activate', 'lA.skipTo(p).then(()=>{const b=lA._segmentBounds[lA.segments.findIndex(s=>s.id==="stage1")];window.__rkStage=v=>Jk.setScrollImmediate(b.start+(b.end-b.start)*v);window.__rkStage(.26)}),Xk.activate');
      }
      if(binary.includes('__rkCoinFrame'))return 'data:text/javascript;base64,'+btoa(binary);
      return 'data:text/javascript;base64,'+btoa(binary.replace(marker,'('+marker+',window.__rkCoinFrame?.(i.coinRing,e.camera,dc))'));
    });
    if(!found)return html;
    const values=Array.from(new Map(edits.map(x=>[x.coin,x])).values());
    return injectHeadStart(result,'<script data-rk-coins>('+coinBridge+')('+jsonForScript(values)+','+editing+')</script>');
  }

  function output(html, s) {
    if (!s?.edits?.length) return html;
    if(s.edits.some(x=>x.caption))html=reel(html,s.edits);
    const faces=s.edits.filter(x=>Number.isInteger(x.coin));
    if(faces.length)html=coins(html,faces,false);
    const patches=s.edits.filter(x=>!x.caption&&!Number.isInteger(x.coin));
    if(!patches.length)return html;
    if (s.live) return injectEnd(html,'<script>('+runtime+')('+apply+','+jsonForScript(patches)+')</script>');
    const doc = new DOMParser().parseFromString(html,'text/html');
    apply(doc,patches);
    return '<!doctype html>'+doc.documentElement.outerHTML;
  }
  const render = renderSite;
  renderSite = function(m,s,opt) {
    return output(s.originalPage || render(m,s,opt),s);
  };

  // Keep callbacks pending while inspecting script-driven movement.
  function frameClock(){
    const raf=requestAnimationFrame.bind(window), cancel=cancelAnimationFrame.bind(window);
    let paused=false, id=0;
    const pending=new Map();
    function queue(i,entry){
      entry.handle=raf(time=>{
        if(paused)return;
        pending.delete(i);
        entry.fn(time);
      });
    }
    window.requestAnimationFrame=fn=>{
      const entry={fn};pending.set(++id,entry);
      if(!paused)queue(id,entry);
      return id;
    };
    window.cancelAnimationFrame=i=>{cancel(pending.get(i)?.handle);pending.delete(i)};
    addEventListener('message',e=>{
      if(e.source!==parent||!e.data?.transport)return;
      const next=['pause','seek'].includes(e.data.transport);
      if(next===paused)return;
      paused=next;
      for(const [i,entry] of pending) if(paused)cancel(entry.handle);else queue(i,entry);
    });
  }
  function inspector(apply) {
    let selected, path, hover;
    const box = document.createElement('div');
    box.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #7455ff;background:#705aff12;display:none';
    document.body.append(box);
    function draw(el) {
      if (!el) return;
      const r = el.getBoundingClientRect();
      Object.assign(box.style,{display:'block',top:r.top+'px',left:r.left+'px',width:r.width+'px',height:r.height+'px'});
    }
    const target = el => el.closest('svg[viewBox][aria-label],svg[viewBox]:has([data-letter])') || el;
    function select(el) {
      if (!el || !document.body.contains(el) || el === box || el.closest('style,script,textarea,noscript')) return;
      selected = el;
      draw(el);
      path = 'body';
      for (let n=el;n!==document.body;n=n.parentElement) {
        if (!n.parentElement || !/^[a-z][a-z0-9-]*$/i.test(n.localName)) return;
        path = 'body>'+n.localName+':nth-child('+([...n.parentElement.children].indexOf(n)+1)+')'+path.slice(4);
      }
      const slots = [];

      if (el.localName==='svg' && el.viewBox.baseVal.width) slots.push([-1,el.getAttribute('aria-label')||'']);
      else el.childNodes.forEach((n,i)=>{ if(n.nodeType===3 && n.data.trim()) slots.push([i,n.data]); });
      const cs = getComputedStyle(el);
      parent.postMessage({rkSelected:true,path,slots,tag:el.localName,reel:el.matches('.win__tag b'),
        motion:cs.animationName, duration:cs.animationDuration, size:cs.fontSize, font:cs.fontFamily},'*');
    }
    addEventListener('pointermove',e=>{hover=target(e.target);draw(hover)},true);
    addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();select(target(e.target))},true);
    addEventListener('message',e=>{
      if(e.source!==parent) return;
      const d=e.data||{};
      if(d.preview && d.preview.path===path) {
        apply(document,[d.preview]);
        selected.getAnimations().forEach(a=>{a.currentTime=0;a.play()});
        draw(selected);scanLayers();
      }
      if(d.up) select(selected?.parentElement);
      if(d.scan) list();
      if(d.layers)scanLayers();
      if(d.reel)document.querySelector('.win')?.scrollIntoView({block:'center'});
      if(Number.isInteger(d.layer)&&nodes[d.layer]){
        const el=nodes[d.layer];
        (el.closest('.win')||el).scrollIntoView({block:'center'});
        select(el);
      }

      if(Number.isInteger(d.choose)) { const el=items[d.choose]; if(el){el.scrollIntoView({block:'center'});select(el)} }
      if(d.transport==='scroll'){
        if(window.__rkStage){window.__rkStage(d.progress);return}
        scrollTo({top:d.progress*(document.scrollingElement.scrollHeight-innerHeight),behavior:'instant'});
        return;
      }
      if(d.transport) for(const a of document.getAnimations()) {
        if(d.transport==='pause') a.pause();
        else if(d.transport==='seek'){a.pause();a.currentTime=(a.effect.getTiming().delay||0)+a.effect.getComputedTiming().duration*d.progress}
        else {if(d.transport==='restart') a.currentTime=0; a.play();}
      }
    });
    let nodes=[];
    function scanLayers(){
      nodes=[];
      const layers=[];
      let count=0;
      for(const el of document.body.querySelectorAll('*')){
        if(layers.length>=1500)break;
        if(el.closest('script,style,noscript,textarea,template,[data-rk-mark]'))continue;
        const image=el.localName==='img';
        let label;
        if(image){
          const deck=el.closest('.win__reel');
          const side=el.closest('.win__shot--left')?'left':'right';
          count++;
          label=deck?'Reel '+side+' · photo '+([...deck.children].indexOf(el)+1):'Image '+count+' · '+(el.alt||el.className||el.parentElement.className||'Photo');
        }else if(el.matches('svg[aria-label][viewBox]'))label=el.getAttribute('aria-label');
        else label=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.data.trim()).join(' ').trim();
        if(!label)continue;
        let thumb;
        if(image && el.naturalWidth && count<=120){
          try{
            const canvas=document.createElement('canvas');
            canvas.width=56;canvas.height=42;
            canvas.getContext('2d').drawImage(el,0,0,56,42);
            thumb=canvas.toDataURL('image/jpeg',.68);
          }catch{}
        }
        layers.push({index:nodes.length,label:label.slice(0,110),image,thumb});nodes.push(el);
      }
      parent.postMessage({rkLayers:layers},'*');
    }
    scanLayers();setTimeout(scanLayers,1200);

    let items=[];
    function list(){
      items=[...new Set(document.getAnimations().map(a=>a.effect?.target).filter(el=>el instanceof Element))].slice(0,200);
      parent.postMessage({rkItems:items.map(el=>el.localName+' · '+(el.getAnimations()[0]?.animationName||el.getAnimations()[0]?.transitionProperty||'Web Animation'))},'*');
    }
    list(); setTimeout(list,900);
  }

  const edit = document.createElement('button');
  edit.className='ghost'; edit.id='rkEdit'; edit.textContent='Edit content & motion';
  $('mVar').before(edit);
  const panel=document.createElement('div');
  panel.id='rkMotion';panel.hidden=true;
  $('mStage').before(panel);
  panel.innerHTML=`
    <div><strong>Motion</strong>
    <button data-op="restart">Replay</button><button data-op="pause">Pause</button><button data-op="play">Play</button>
    <select id="rkMode" aria-label="Timeline"><option value="seek">Animation</option><option value="scroll">Page scroll</option></select>
    <input type="range" min="0" max="100" value="0" aria-label="Animation progress">
    <select aria-label="Animated elements" id="rkItems"></select><button id="rkScan">Animations</button><button id="rkList">Content</button>
    <button id="rkUndo">Undo edit</button><button id="rkParent">Select parent</button>
    <span id="rkStatus">Click a word, logo or animated element.</span></div>
    <form hidden id="rkFields">
    <input type="file" id="rkImage" aria-label="Replace image" accept="image/jpeg,image/png,image/webp,image/gif,image/avif">
    <select id="rkFit" aria-label="Image fit"><option value="">Image fit</option><option>cover</option><option>contain</option><option>fill</option></select>
    <select id="rkAlign" aria-label="Alignment"><option value="">Align</option><option>left</option><option>center</option><option>right</option></select>
    <input type="number" id="rkHeight" min=".1" max="10" step=".05" placeholder="Leading" aria-label="Line height">
    <select id="rkSlot" aria-label="Text node"></select>
    <textarea id="rkWords" rows="1" placeholder="Replace text" aria-label="Replace text"></textarea>
    <select id="rkFont" aria-label="Typeface"><option value="">Typeface</option><option>Arial</option><option>Georgia</option><option>Impact</option><option>Courier New</option><option>system-ui</option></select>
    <input type="number" id="rkSize" min="1" max="2000" placeholder="Size px" aria-label="Size px">
    <select id="rkWeight" aria-label="Weight"><option value="">Weight</option><option>300</option><option>400</option><option>600</option><option>700</option><option>900</option></select>
    <input type="number" id="rkTracking" min="-50" max="200" step=".1" placeholder="Track px" aria-label="Tracking px">
    <input type="color" id="rkColor" aria-label="Text color" title="Text color">
    <select id="rkEffect" aria-label="Motion effect"><option value="">Keep motion</option><option>Rise</option><option>Reveal</option><option>Zoom</option><option>Fade</option><option>None</option></select>
    <input type="number" id="rkScale" min="1" max="2000" placeholder="Scale %" aria-label="Scale percent">
    <input type="number" id="rkTime" min="1" max="600000" placeholder="Time ms" aria-label="Duration ms">
    <input type="number" id="rkDelay" min="-60000" max="60000" placeholder="Delay ms" aria-label="Delay ms">
    <select id="rkEase" aria-label="Easing"><option value="">Easing</option><option>linear</option><option>ease-in</option><option>ease-out</option><option>ease-in-out</option></select>
    <select id="rkLoop" aria-label="Repeat"><option value="">Repeat</option><option value="1">Once</option><option value="infinite">Loop</option></select>
    <button type="submit">Apply</button></form>`;
  const sheet=document.createElement('style');
  sheet.textContent=`
    #rkMotion{background:#181822;color:#f7f6ff;padding:10px;max-height:36vh;overflow:auto;font:13px system-ui}
    #rkMotion>div,#rkFields:not([hidden]){display:flex;align-items:center;flex-wrap:wrap;gap:6px}
    #rkFields:not([hidden]){margin-top:8px}
    #rkMotion :is(input,button,select,textarea){font:inherit;background:#30303e;color:white;border:1px solid #515161;border-radius:6px;height:32px;padding:5px;max-width:180px}
    #rkMotion :is(button:hover,button[type=submit]){background:#5945dc}
    #rkMotion input[type=number]{width:86px}#rkMotion input::placeholder{color:#ccc}
    #rkMotion textarea{flex:1;min-width:155px;max-width:420px}#rkStatus{color:#cdc7ff;overflow-wrap:anywhere}
    #rkMotion [hidden]{display:none!important}
  `;
  document.head.append(sheet);
  let frame, current, slots, color;
  const send=data=>frame?.contentWindow?.postMessage(data,'*');
  const form=$('rkFields');
  function mount(){
    captions=[];activeCaption=null;layers=[];hasCoins=false;activeCoin=null;
    const s=state.current;
    reel(s.originalPage||(s.live && designFor(s)?.liveBase)||MPICK.html,s.edits||[],captions);
    content();
    form.hidden=true; current=null;panel.querySelector('[type=range]').value=0;
    $('rkUndo').disabled=!state.current.edits?.length;
    $('rkStatus').textContent='Click a word, logo or animated element.';
    frame=document.createElement('iframe');
    frame.title='Edit text and motion';
    frame.setAttribute('sandbox','allow-scripts');
    const nonce=crypto.getRandomValues(new Uint32Array(4)).join('');
    let html=injectPreviewCss(MPICK.html);
    if(MPICK.s.live && html.includes('shards-petals-coins.ktx2')){
      html=coins(html,(s.edits||[]).filter(x=>Number.isInteger(x.coin)),true);
      hasCoins=html.includes('data-rk-coins');content();
      if(hasCoins){
        $('rkMode').value='scroll';
        panel.querySelector('[type=range]').value=26;
        $('rkStatus').textContent='Loading the coin scene · Click a logo or choose one in Content';
      }
    }
    if(MPICK.s.live) html=injectHeadStart(html,SRCDOC_SHIM+'<script>('+frameClock+')()</script>');
    else html=injectHeadStart(html,'<meta http-equiv="Content-Security-Policy" content="script-src \'nonce-'+nonce+'\'">');
    frame.srcdoc=injectEnd(html,'<script nonce="'+nonce+'">('+inspector+')('+apply+')</script>');
    $('mStage').replaceChildren(frame);
  }
  function end(){
    drawer.hidden=true;panel.hidden=true;frame=null;edit.textContent='Edit content & motion';
    $('mPick').disabled=false;
  }
  const show=setModalDoc;
  setModalDoc=function(html,s){
    show(html,s);end();
    edit.hidden=!!(state.current?._built||state.current?._tgt);
    if(state.current?.originalPage) $('mVar').hidden=$('mSave').hidden=true;
  };
  edit.onclick=()=>{
    if(!panel.hidden){setModalDoc(MPICK.html,MPICK.s);return}
    closeModalPick(); $('mPick').disabled=true;
    edit.textContent='Done editing';panel.hidden=false;drawer.hidden=false;filter='All';search.value='';mount();
  };
  panel.querySelectorAll('[data-op]').forEach(b=>b.onclick=()=>b.dataset.op==='restart' && !$('rkItems').options[1] ? mount() : send({transport:b.dataset.op}));
  panel.querySelector('[type=range]').oninput=e=>send({transport:$('rkMode').value,progress:e.target.value/100});
    const drawer=document.createElement('aside');
  drawer.id='rkDrawer';drawer.hidden=true;
  drawer.innerHTML=`<header><strong>Content</strong><button aria-label="Close content">×</button></header>
    <input type="search" placeholder="Find a word or image" aria-label="Search content">
    <nav><button>All</button><button>Text</button><button>Images</button></nav><section></section>`;
  const stage=$('mStage');
  const layout=document.createElement('div');
  layout.id='rkLayout';stage.before(layout);layout.append(stage,drawer);
  sheet.textContent+=`
    #rkLayout{display:flex;flex:1;min-height:0}
    #rkDrawer{width:min(270px,40vw);background:#fafafa;color:#202029;padding:12px;display:flex;flex-direction:column;gap:10px;border-left:1px solid #dedee5}
    #rkDrawer[hidden],#rkLayout[hidden]{display:none}
    #rkDrawer header,#rkDrawer nav{display:flex;align-items:center;justify-content:space-between;gap:4px}
    #rkDrawer :is(input,button){background:white;color:#272632;border:1px solid #e1e1e8;padding:8px;border-radius:7px;min-width:0;font:13px system-ui;text-align:left}
    #rkDrawer nav button{flex:1;text-align:center}
    #rkDrawer section{overflow:auto;min-height:0;display:flex;flex-direction:column;gap:5px}
    #rkDrawer section button{display:flex;align-items:center;gap:8px;overflow-wrap:anywhere}
    #rkDrawer section b{font:600 10px system-ui;color:#715cc1;min-width:23px}
    #rkDrawer button:is(:hover,.active){background:#edeaff;border-color:#8d77f3}
    #rkMotion #rkImage{max-width:255px}
    @media(max-width:700px){#rkLayout{flex-direction:column}#rkDrawer{width:100%;max-height:32%;padding:6px}#rkDrawer header,#rkDrawer nav{display:none}}
  `;
  let hasCoins=false,activeCoin=null;
  function chooseCoin(i){
    activeCoin=i;activeCaption=null;current=null;selectedImage=true;
    form.reset();form.hidden=false;
    for(const field of form.elements)field.hidden=field.id!=='rkImage'&&field.type!=='submit';
    $('rkStatus').textContent='Floating logo '+(i+1)+' · Choose a square image, then Apply';
  }
  let layers=[],captions=[],activeCaption=null,filter='All',selectedImage=false;
  const search=drawer.querySelector('input');
  function content(){
    const section=drawer.querySelector('section');
    section.replaceChildren();
    const faces=hasCoins?Array.from({length:8},(_,coin)=>({image:true,coin,label:'Floating logo '+(coin+1)})):[];
    const records=[...faces,...captions.map(([caption,label])=>({caption,label:'Slide '+caption+' · '+label})),...layers];
    for(const row of records){
      const {label,image,index,caption}=row;
      if(filter!=='All' && (filter==='Images')!==!!image)continue;
      if(!label.toLowerCase().includes(search.value.toLowerCase()))continue;
      const b=document.createElement('button'),icon=document.createElement('b');
      icon.textContent=image?'IMG':caption?'AB':'T';
      if(image && typeof row.thumb==='string' && /^data:image\/jpeg;base64,[a-z0-9+/=]{1,12000}$/i.test(row.thumb)){
        const img=document.createElement('img');img.width=45;img.height=34;img.src=row.thumb;icon.replaceChildren(img);icon.style.minWidth='45px';
      }
      b.append(icon,document.createTextNode(label));section.append(b);
      b.onclick=()=>{
        section.querySelector('.active')?.classList.remove('active');b.classList.add('active');
        if(row.coin!=null){chooseCoin(row.coin);return}
        activeCoin=null;
        if(!caption){send({layer:index});return}
        activeCaption=caption;current=null;form.hidden=false;form.reset();
        for(const field of form.elements)field.hidden=field.id!=='rkWords'&&field.type!=='submit';
        $('rkWords').value=captions.find(x=>x[0]===caption)[1];
        $('rkStatus').textContent='Rotating caption · Apply reloads the animation';
        send({reel:true});
      };
    }
    if(!section.childElementCount)section.textContent='No matching layers';
  }
  search.oninput=content;
  drawer.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{
    filter=b.textContent;
    drawer.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));
    content();
  });
  drawer.querySelector('header button').onclick=()=>drawer.hidden=true;
  $('rkList').onclick=()=>{drawer.hidden=!drawer.hidden;if(!drawer.hidden)send({layers:true})};

  $('rkScan').onclick=()=>send({scan:true});
  $('rkParent').onclick=()=>send({up:true});
  $('rkItems').onchange=e=>send({choose:e.target.selectedIndex-1});
  $('rkSlot').onchange=()=>{$('rkWords').value=slots[$('rkSlot').selectedIndex]?.[1]||''};
  $('rkColor').oninput=()=>color=true;
  addEventListener('message',e=>{
    if(!frame?.isConnected||e.source!==frame.contentWindow)return;
    const d=e.data||{};

    if(hasCoins&&Number.isInteger(d.rkCoin)&&d.rkCoin>=0&&d.rkCoin<8){chooseCoin(d.rkCoin);return}
    if(Array.isArray(d.rkLayers)){
      layers=d.rkLayers.slice(0,1500).filter(x=>typeof x?.label==='string'&&Number.isInteger(x.index));
      content();
    }
    if(Array.isArray(d.rkItems)) {
      $('rkItems').replaceChildren(new Option(d.rkItems.length+' animated elements'),...d.rkItems.slice(0,500).map(x=>new Option(String(x).slice(0,100))));
    }
    if(!d.rkSelected||typeof d.path!=='string'||!/^body(>[a-z][a-z0-9-]*:nth-child\([0-9]+\))*$/i.test(d.path)||!Array.isArray(d.slots))return;
    const cap=d.reel&&captions.find(x=>x[1]===d.slots[0]?.[1]);
    if(cap){
      drawer.hidden=false;filter='All';search.value='';content();
      drawer.querySelectorAll('section button')[captions.indexOf(cap)].click();return;
    }
    activeCoin=null;current=d.path; slots=d.slots.filter(x=>Array.isArray(x)&&Number.isInteger(x[0])&&typeof x[1]==='string');
    form.reset();form.hidden=false;color=false;activeCaption=null;
    for(const field of form.elements)field.hidden=false;
    selectedImage=d.tag==='img';
    $('rkImage').hidden=$('rkFit').hidden=!selectedImage;
    for(const k of ['Font','Align','Height','Weight','Tracking','Color','Size'])$('rk'+k).hidden=selectedImage;
    $('rkSlot').replaceChildren(...slots.map(([i,v])=>new Option(v.trim().slice(0,25),i)));
    $('rkSlot').hidden=slots.length<2;$('rkWords').hidden=!slots.length;$('rkSlot').onchange();
    $('rkStatus').textContent=String(d.tag)+' · '+d.size+' · '+d.motion+' '+d.duration+(slots[0]?.[0]===-1?' · Typing replaces outlined art with fitted type.':'');
  });
  function save(){
    const s=state.current;
    MPICK.html=renderSite(viewModel(),s,{preview:true,base:state.base});
    if(isSaved(s)){
      state.saved=state.saved.map(x=>x.id===s.id?s:x);
      store.set('reskin.saved',state.saved);
    }
    $('rkUndo').disabled=!s.edits.length;
  }
  $('rkUndo').onclick=()=>{state.current.edits.pop();save();mount()};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(activeCaption){
      (state.current.edits??=[]).push({caption:activeCaption,words:$('rkWords').value});
      save();mount();return;
    }
    if(activeCoin!=null){
      const file=$('rkImage').files[0],coin=activeCoin,owner=frame;
      if(!file||!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type))return toast('Choose a PNG, JPEG, WebP, GIF or AVIF');
      const reader=new FileReader();
      reader.onload=()=>{
        if(owner!==frame||!frame.isConnected||coin!==activeCoin)return;
        const face={coin,image:reader.result};
        (state.current.edits??=[]).push(face);
        save();send({rkFace:face});
        $('rkStatus').textContent='Logo '+(coin+1)+' updated · Play to see it spin';
      };
      reader.readAsDataURL(file);return;
    }
    if(!current)return;
    const css={}, val=id=>$('rk'+id).value;
    const item={path:current,css};
    const slot=slots[$('rkSlot').selectedIndex];
    if(slot && (slot[1]!==val('Words') || (slot[0]===-1 && ['Font','Size','Weight','Tracking'].some(k=>val(k))))) {
      item.slot=slot[0];item.words=val('Words');
    }
    if(selectedImage&&val('Fit'))css['object-fit']=val('Fit');
    if(val('Scale'))css.scale=String(val('Scale')/100);
    if(val('Align'))css['text-align']=val('Align');
    if(val('Height'))css['line-height']=val('Height');
    if(color)css.color=val('Color');
    for(const [id,k,u] of [['Font','font-family'],['Weight','font-weight'],['Size','font-size','px'],['Tracking','letter-spacing','px'],['Time','animation-duration','ms'],['Delay','animation-delay','ms'],['Ease','animation-timing-function'],['Loop','animation-iteration-count']])
      if(val(id))css[k]=val(id)+(u||'');
    if(val('Effect')==='None')css.animation='none';
    else if(val('Effect')){item.effect=val('Effect');css['animation-duration']??='650ms'}
    const file=$('rkImage').files[0];
    if(selectedImage&&file){
      if(!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type))return toast('Choose a PNG, JPEG, WebP, GIF or AVIF');
      const owner=frame;
      item.image=await new Promise(resolve=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve(null);reader.readAsDataURL(file);
      });
      if(!item.image||frame!==owner||item.path!==current)return;
    }
    if(!Object.keys(css).length && item.words==null&&!item.image)return;
    (state.current.edits??=[]).push(item);
    save();send({preview:item});send({scan:true});
    if(item.image)setTimeout(()=>send({layers:true}),350);
    $('rkStatus').textContent='Applied · included in Copy HTML and Download';
  };

  const file=document.createElement('input');
  file.type='file';file.accept='.html,.htm';file.hidden=true;file.id='rkFile';
  document.body.append(file);
  for(const id of ['landSample','tPick']){
    const button=document.createElement('button');
    button.type='button';button.className=$(id).className;button.textContent='Edit an HTML file';
    $(id).after(button);button.onclick=()=>file.click();
  }
  file.onchange=async()=>{
    const f=file.files[0];if(!f)return;
    file.value='';
    const s={id:newId(),name:f.name,live:true,originalPage:await f.text()};
    state.current=s;
    $('modal').hidden=false;document.body.style.overflow='hidden';
    $('mName').textContent=f.name;$('mInfo').textContent='Local HTML · download to keep your edits';
    setModalDoc(s.originalPage,s);edit.click();
  };
})();

