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
  // ---- Adapters for specific saved pages ----
  // Two pages need their own handling because their words and pictures live inside bundled scripts.
  // Everything else in this file works on any page. (The editor below marks its adapter hooks "adapter:".)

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
    badge.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #ff5b37;border-radius:50%;display:none;color:white;font:bold 13px system-ui;text-shadow:0 1px 3px black';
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

  // ---- End of adapters ----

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
  PAGE_PASSES.push((html,s)=>output(html,s));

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
    let selected, path, hover, pass;   // pass: clicks go to the page
    const box = document.createElement('div');
    box.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #ff5b37;background:#ff5b3714;display:none';
    document.body.append(box);
    function draw(el) {
      if (!el || pass) return;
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
        motion:cs.animationName, duration:cs.animationDuration, size:cs.fontSize, font:cs.fontFamily, color:cs.color},'*');
    }
    addEventListener('pointermove',e=>{if(pass||e.altKey)return;hover=target(e.target);draw(hover)},true);
    addEventListener('click',e=>{if(pass||e.altKey)return;e.preventDefault();e.stopImmediatePropagation();select(target(e.target))},true);
    addEventListener('message',e=>{
      if(e.source!==parent) return;
      const d=e.data||{};
      if(d.preview && d.preview.path===path) {
        apply(document,[d.preview]);
        selected.getAnimations().forEach(a=>{a.currentTime=0;a.play()});
        draw(selected);scanLayers();
      }
      if('interact' in d){pass=d.interact;if(pass)box.style.display='none';else draw(selected)}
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

  // ---- The editor panel ----
  // The page sits on the left with a timeline under it. One panel on the right holds
  // Template (stories.js adds it), Selected and Content.
  const FIELD=(id,label,control,cls='')=>`<label class="rk-f ${cls}">${label}${control.replace('>',' id="'+id+'">')}</label>`;
  const opts=list=>list.map(o=>`<option>${o}</option>`).join('');
  const edit = document.createElement('button');
  edit.className='ghost'; edit.id='rkEdit'; edit.textContent='Edit';
  edit.title='Edit words, pictures and motion';
  $('mVar').before(edit);

  const timeline=document.createElement('div');
  timeline.id='rkTimeline';timeline.hidden=true;
  timeline.innerHTML=`<div class="rk-tl">
    <button class="ghost" data-op="restart">Replay</button>
    <button class="ghost" id="rkPlay" aria-label="Pause">Pause</button>
    <select id="rkMode" aria-label="Timeline follows"><option value="seek">Animation</option><option value="scroll">Page scroll</option></select>
    <input type="range" min="0" max="100" value="0" aria-label="Progress">
    <select aria-label="Animated elements" id="rkItems"></select>
    <div class="seg rk-use" role="group" aria-label="Page clicks" title="Hold Alt to click the page without leaving Select"><button class="on" aria-pressed="true">Select</button><button aria-pressed="false">Use page</button></div></div>
    <p id="rkStatus" role="status"></p>`;

  const panel=document.createElement('aside');
  panel.id='rkPanel';panel.hidden=true;panel.setAttribute('aria-label','Edit this page');
  panel.innerHTML=`
    <section class="rk-grp" id="rkTemplate" hidden><h4>Template</h4></section>
    <section class="rk-grp"><h4>Selected</h4>
      <p class="rk-empty" id="rkEmpty">Click a word, picture or moving part on the page.</p>
      <form hidden id="rkFields"><div class="rk-grid">
        ${FIELD('rkSlot','Which text','<select></select>','span2')}
        ${FIELD('rkWords','Text','<textarea rows="2"></textarea>','span2')}
        ${FIELD('rkFont','Typeface',`<select><option value="">Keep</option>${opts(['Arial','Georgia','Impact','Courier New','system-ui'])}</select>`)}
        ${FIELD('rkSize','Size (px)','<input type="number" min="1" max="2000">')}
        ${FIELD('rkWeight','Weight',`<select><option value="">Keep</option>${opts([300,400,600,700,900])}</select>`)}
        ${FIELD('rkTracking','Letter spacing (px)','<input type="number" min="-50" max="200" step=".1">')}
        ${FIELD('rkHeight','Line height','<input type="number" min=".1" max="10" step=".05">')}
        ${FIELD('rkAlign','Align',`<select><option value="">Keep</option>${opts(['left','center','right'])}</select>`)}
        ${FIELD('rkColor','Text colour','<input type="color">')}
        ${FIELD('rkImage','Replace picture','<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif">','span2')}
        ${FIELD('rkFit','Picture fit',`<select><option value="">Keep</option>${opts(['cover','contain','fill'])}</select>`)}
        <h5 class="rk-sub span2">Motion</h5>
        ${FIELD('rkEffect','Entrance',`<select><option value="">Keep motion</option>${opts(['Rise','Reveal','Zoom','Fade','None'])}</select>`)}
        ${FIELD('rkScale','Scale (%)','<input type="number" min="1" max="2000">')}
        ${FIELD('rkTime','Duration (ms)','<input type="number" min="1" max="600000">')}
        ${FIELD('rkDelay','Delay (ms)','<input type="number" min="-60000" max="60000">')}
        ${FIELD('rkEase','Easing',`<select><option value="">Keep</option>${opts(['linear','ease-in','ease-out','ease-in-out'])}</select>`)}
        ${FIELD('rkLoop','Repeat','<select><option value="">Keep</option><option value="1">Once</option><option value="infinite">Loop</option></select>')}
      </div><div class="rk-acts"><button type="submit" class="primary">Apply</button></div></form>
      <div class="rk-acts"><button type="button" class="ghost" id="rkParent">Select parent</button><button type="button" class="ghost" id="rkUndo">Undo edit</button></div>
    </section>
    <section class="rk-grp rk-content"><h4>Content</h4>
      <input type="search" placeholder="Find a word or picture" aria-label="Search content">
      <div class="seg" role="group" aria-label="Show"><button class="on" aria-pressed="true">All</button><button aria-pressed="false">Text</button><button aria-pressed="false">Images</button></div>
      <div class="rk-list"></div>
    </section>`;

  const stage=$('mStage'), layout=document.createElement('div'), main=document.createElement('div');
  layout.id='rkLayout';main.id='rkMain';
  stage.before(layout);main.append(stage,timeline);layout.append(main,panel);

  let frame, current, slots, color, usePage=false;
  let hasCoins=false,activeCoin=null,layers=[],captions=[],activeCaption=null,filter='All',selectedImage=false;
  const send=data=>frame?.contentWindow?.postMessage(data,'*');
  const form=$('rkFields'), range=timeline.querySelector('[type=range]'), play=$('rkPlay');
  const search=panel.querySelector('[type=search]'), list=panel.querySelector('.rk-list'), seg=panel.querySelector('.seg'), useSeg=timeline.querySelector('.rk-use');
  const status=text=>{$('rkStatus').textContent=text};
  const setPlaying=on=>{play.textContent=on?'Pause':'Play';play.setAttribute('aria-label',play.textContent);play.dataset.on=on};

  // Selected group: show the form, or the hint. ids limits which fields show.
  function showForm(on,ids){
    form.hidden=!on;$('rkEmpty').hidden=on;
    if(!on)return;
    form.reset();
    for(const el of form.elements)if(el.type!=='submit')el.closest('label').hidden=!!ids&&!ids.includes(el.id);
    form.querySelector('.rk-sub').hidden=!!ids;
    form.closest('section').scrollIntoView({block:'start'});
  }
  const hideFields=(ids,on)=>ids.forEach(k=>{$('rk'+k).closest('label').hidden=on});

  const USE_MSG='Use page: click through intros and menus, then switch back to Select.';
  // Select / Use page: in Use page the frame's clicks and hovers reach the page
  function syncUse(){useSeg.querySelectorAll('button').forEach((b,i)=>{b.classList.toggle('on',!!i===usePage);b.setAttribute('aria-pressed',!!i===usePage)})}
  useSeg.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    usePage=b===useSeg.lastElementChild;syncUse();send({interact:usePage});
    status(usePage?USE_MSG:'');
  };
  function mount(){
    captions=[];activeCaption=null;layers=[];hasCoins=false;activeCoin=null;
    const s=state.current;
    reel(s.originalPage||(s.live && designFor(s)?.liveBase)||MPICK.html,s.edits||[],captions);   // adapter: reel captions
    content();
    showForm(false);current=null;range.value=0;setPlaying(true);
    $('rkUndo').disabled=!state.current.edits?.length;
    $('rkParent').disabled=true;
    status(usePage?USE_MSG:'');
    frame=document.createElement('iframe');
    frame.title='Edit text and motion';
    frame.setAttribute('sandbox','allow-scripts');
    const nonce=crypto.getRandomValues(new Uint32Array(4)).join('');
    let html=injectPreviewCss(MPICK.html);
    if(MPICK.s.live && html.includes('shards-petals-coins.ktx2')){   // adapter: coin ring
      html=coins(html,(s.edits||[]).filter(x=>Number.isInteger(x.coin)),true);
      hasCoins=html.includes('data-rk-coins');content();
      if(hasCoins){
        $('rkMode').value='scroll';
        range.value=26;
        status('Loading the coin scene. Click a logo, or choose one in Content.');
      }
    }
    if(MPICK.s.live) html=injectHeadStart(html,SRCDOC_SHIM+'<script>('+frameClock+')()</script>');
    else html=injectHeadStart(html,'<meta http-equiv="Content-Security-Policy" content="script-src \'nonce-'+nonce+'\'">');
    frame.srcdoc=injectEnd(html,'<script nonce="'+nonce+'">('+inspector+')('+apply+')</script>');
    frame.onload=()=>send({interact:usePage});   // keep the mode across re-mounts
    $('mStage').replaceChildren(frame);
  }
  function end(){
    $('modal').classList.remove('editing');
    panel.hidden=timeline.hidden=true;frame=null;edit.textContent='Edit';
    const pick=$('mPick');if(pick)pick.disabled=false;   // grab.js creates it after the hooks run on the first preview
  }
  MODAL_HOOKS.push((html,s)=>{
    end();
    edit.hidden=!!(state.current?._built||state.current?._tgt);
    if(state.current?.originalPage) $('mVar').hidden=$('mSave').hidden=true;
  });
  edit.onclick=()=>{
    if(!panel.hidden){setModalDoc(MPICK.html,MPICK.s);return}
    closeModalPick(); $('mPick').disabled=true;
    edit.textContent='Done';$('modal').classList.add('editing');panel.hidden=timeline.hidden=false;
    filter='All';search.value='';usePage=false;syncUse();syncSeg();mount();
  };

  // timeline
  timeline.querySelector('[data-op=restart]').onclick=()=>{
    setPlaying(true);
    if(!$('rkItems').options[1])mount();else{send({transport:'restart'});send({scan:true})}
  };
  play.onclick=()=>{const on=play.dataset.on!=='true';setPlaying(on);send({transport:on?'play':'pause'})};
  range.oninput=e=>{
    const mode=$('rkMode').value;
    if(mode==='seek')setPlaying(false);   // seeking holds the animation
    send({transport:mode,progress:e.target.value/100});
  };
  $('rkItems').onchange=e=>send({choose:e.target.selectedIndex-1});
  $('rkParent').onclick=()=>send({up:true});
  $('rkSlot').onchange=()=>{$('rkWords').value=slots[$('rkSlot').selectedIndex]?.[1]||''};
  $('rkColor').oninput=()=>color=true;

  // Content group
  function chooseCoin(i){   // adapter: coin ring
    activeCoin=i;activeCaption=null;current=null;selectedImage=true;
    showForm(true,['rkImage']);
    status('Floating logo '+(i+1)+'. Choose a square image, then Apply.');
  }
  function syncSeg(){seg.querySelectorAll('button').forEach(b=>{const on=b.textContent===filter;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)})}
  function content(){
    list.replaceChildren();
    const faces=hasCoins?Array.from({length:8},(_,coin)=>({image:true,coin,label:'Floating logo '+(coin+1)})):[];
    const records=[...faces,...captions.map(([caption,label])=>({caption,label:'Slide '+caption+' · '+label})),...layers];
    for(const row of records){
      const {label,image,index,caption}=row;
      if(filter!=='All' && (filter==='Images')!==!!image)continue;
      if(!label.toLowerCase().includes(search.value.toLowerCase()))continue;
      const b=document.createElement('button'),icon=document.createElement('b');
      b.type='button';
      icon.textContent=image?'IMG':caption?'AB':'T';
      if(image && typeof row.thumb==='string' && /^data:image\/jpeg;base64,[a-z0-9+/=]{1,12000}$/i.test(row.thumb)){
        const img=document.createElement('img');img.width=45;img.height=34;img.alt='';img.src=row.thumb;icon.replaceChildren(img);icon.classList.add('pic');
      }
      const text=document.createElement('span');text.textContent=label;
      b.append(icon,text);list.append(b);
      b.onclick=()=>{
        list.querySelector('.active')?.classList.remove('active');b.classList.add('active');
        if(row.coin!=null){chooseCoin(row.coin);return}
        activeCoin=null;
        if(!caption){send({layer:index});return}
        activeCaption=caption;current=null;   // adapter: reel captions
        showForm(true,['rkWords']);
        $('rkWords').value=captions.find(x=>x[0]===caption)[1];
        status('Rotating caption. Apply reloads the animation.');
        send({reel:true});
      };
    }
    if(!list.childElementCount){const none=document.createElement('p');none.className='rk-empty';none.textContent='Nothing matches.';list.append(none)}
  }
  search.oninput=content;
  seg.onclick=e=>{const b=e.target.closest('button');if(!b)return;filter=b.textContent;syncSeg();content()};

  // messages from the page being edited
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
    if(cap){   // adapter: reel captions
      filter='All';search.value='';syncSeg();content();
      list.querySelectorAll('button')[captions.indexOf(cap)].click();return;
    }
    activeCoin=null;current=d.path; slots=d.slots.filter(x=>Array.isArray(x)&&Number.isInteger(x[0])&&typeof x[1]==='string');
    showForm(true);color=false;activeCaption=null;
    selectedImage=d.tag==='img';
    hideFields(['Image','Fit'],!selectedImage);
    hideFields(['Font','Align','Height','Weight','Tracking','Color','Size'],selectedImage);
    $('rkSlot').replaceChildren(...slots.map(([i,v])=>new Option(v.trim().slice(0,25),i)));
    $('rkSlot').closest('label').hidden=slots.length<2;$('rkWords').closest('label').hidden=!slots.length;$('rkSlot').onchange();
    $('rkParent').disabled=false;
    // start the colour picker at the element's own colour, not black
    const rgb=typeof d.color==='string'&&d.color.match(/\d+(\.\d+)?/g);
    if(rgb&&rgb.length>=3)$('rkColor').value='#'+rgb.slice(0,3).map(n=>Math.round(+n).toString(16).padStart(2,'0')).join('');
    status(String(d.tag)+' · '+d.size+(d.motion&&d.motion!=='none'?' · '+d.motion+' '+d.duration:' · no motion')+(slots[0]?.[0]===-1?' · Typing replaces outlined art with fitted type.':''));
  });

  // saving edits
  function save(){
    const s=state.current;
    MPICK.html=renderPage(viewModel(),s,{preview:true,base:state.base});
    if(isSaved(s)){
      state.saved=state.saved.map(x=>x.id===s.id?s:x);
      store.set('reskin.saved',state.saved);
    }
    $('rkUndo').disabled=!s.edits.length;
  }
  $('rkUndo').onclick=()=>{state.current.edits.pop();save();mount()};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(activeCaption){   // adapter: reel captions
      (state.current.edits??=[]).push({caption:activeCaption,words:$('rkWords').value});
      save();mount();return;
    }
    if(activeCoin!=null){   // adapter: coin ring
      const file=$('rkImage').files[0],coin=activeCoin,owner=frame;
      if(!file||!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type))return toast('Choose a PNG, JPEG, WebP, GIF or AVIF');
      const reader=new FileReader();
      reader.onload=()=>{
        if(owner!==frame||!frame.isConnected||coin!==activeCoin)return;
        const face={coin,image:reader.result};
        (state.current.edits??=[]).push(face);
        save();send({rkFace:face});
        status('Logo '+(coin+1)+' updated. Play to see it spin.');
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
    status('Applied. It is included in Copy HTML and Download.');
  };

  // Open an HTML file from your computer (the last card on the Templates tab)
  const file=document.createElement('input');
  file.type='file';file.accept='.html,.htm';file.hidden=true;file.id='rkFile';
  document.body.append(file);
  file.onchange=async()=>{
    const f=file.files[0];if(!f)return;
    file.value='';
    const s={id:newId(),name:f.name,live:true,originalPage:await f.text()};
    state.current=s;
    $('modal').hidden=false;document.body.style.overflow='hidden';
    $('mName').textContent=f.name;$('mInfo').textContent='Your file. Download to keep your edits.';
    setModalDoc(s.originalPage,s);edit.click();
  };
})();
