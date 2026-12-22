// The 3D runtime (~600 KB) and the template artwork (~300 KB) load only when someone opens Templates.
const lazyScript=(()=>{const seen={};return name=>seen[name]??=new Promise((ok,fail)=>{const s=document.createElement('script');s.src=name+'.js?v='+(window.RESKIN_VERSION||'');s.onload=ok;s.onerror=()=>{delete seen[name];fail(new Error('Could not load '+name))};document.head.append(s)})})();
const loadArt=()=>lazyScript('object-art'), loadRuntime=()=>lazyScript('objects');
const storyLibrary = [
  ['Solar Drift','Scroll story','Helios','Solar Drift','A field recording of light in motion.','Solar observatory','The long exposure','A single orbit traces the changing temperature of a star. Follow the light from its first flare to the last ember.','#171411','#fff4de','#ff6739','Arial'],
  ['Orbit Works','3D showcase','Orbit Works','In good company.','A collection of objects that move together.','Series 01','A closer look','Drag the sculpture to turn it. Each face in the orbit belongs to a different collaborator.','#d5f4ea','#093d39','#67edbe','Georgia'],
  ['Full Volume','Kinetic type','Radio FM','TURN IT UP','Live from the warehouse. Fridays at eight.','On air','After dark','A new artist takes the controls every week. Come for the opening set and stay until the lights come up.','#d4fc32','#121511','#676cfe','Arial'],
  ['Petal Index','Editorial','Forma','In Bloom','Studies in shape and soft light.','Issue 04','An anatomy of petals','The curve of each petal catches a different shade of afternoon light. Photographed in the studio over four spring mornings.','#fff1dc','#522213','#ed8052','Georgia'],
  ['Soft Archive','Image gallery','Archive','Soft Archive','A moving collection of material experiments.','Selected objects','Material studies','A collection of small experiments in reflection, repetition and balance. Select an object to view it at full scale.','#171822','#edeaff','#adbcff','Arial'],
  ['Offset Office','Creative agency','Offset®','Offset Office','An independent design practice in Amsterdam.','Studio profile','Design at every scale','Our team builds identities, digital experiences and spaces. Each project begins with a prototype.','#4433ce','#ffffff','#b5f885','Arial']
];
function newStory(i){
  const [name,category,brand,title,subtitle,section,heading,body,bg,ink,accent,font]=storyLibrary[i];
  return {i,name,category,brand,title,subtitle,section,heading,body,bg,ink,accent,font,speed:1,logos:[]};
}
function storyRuntime(config){
  addEventListener('message',e=>{
    if(e.source!==parent)return;
    if(e.data?.transport==='seek')config.seek?.(e.data.progress);
    if(e.data?.transport==='restart')config.seek?.(0);
  });
  const low=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hero=document.querySelector('.hero');
  function scroll(){
    const progress=Math.max(0,Math.min(1,-hero.parentElement.getBoundingClientRect().top/innerHeight));
    hero.style.setProperty('--scroll',low?0:progress);
  }
  addEventListener('scroll',scroll,{passive:true});scroll();
  const canvas=document.querySelector('canvas');
  if(canvas){
    if(config.model)config.model=Uint8Array.from(atob(config.model),c=>c.charCodeAt(0)).buffer;
    if(low)config.speed=0;
    mountObject(canvas,config).then(()=>{
      document.querySelector('.fallback').style.visibility='hidden';
    }).catch(()=>{
      document.querySelector('.hint').textContent='3D unavailable · showing the original artwork';
    });
  }
  for(const img of document.querySelectorAll('.collection img')){
    img.tabIndex=0;
    img.onclick=()=>{
      const d=document.querySelector('dialog');
      d.querySelector('img').src=img.src;d.showModal();
    };
    img.onkeydown=e=>{if(e.key==='Enter')img.click()};
  }
  const track=document.querySelector('.track');
  if(track){
    const copies=[...track.children];
    new MutationObserver(changes=>{
      for(const {target} of changes){
        const twin=copies[(copies.indexOf(target)+6)%12];
        if(twin.src!==target.src)twin.src=target.src;
      }
    }).observe(track,{subtree:true,attributes:true,attributeFilter:['src']});
  }
  const dialog=document.querySelector('dialog');
  dialog.onclick=()=>dialog.close();
  const play=document.querySelector('.play');
  let rate=config.speed;
  play.onclick=()=>{
    const paused=play.getAttribute('aria-pressed')!=='true';
    play.setAttribute('aria-pressed',paused);
    play.textContent=paused?'Play':'Pause';
    config.speed=paused?0:rate;
    document.getAnimations().forEach(a=>paused?a.pause():a.play());
  };
}
function storyPage(o,thumb=false){
  const {i}=o;
  const art=k=>window.objectArt[k%6];
  const logos=['✦','◉','✳','◒','✚','↗','✿','◆'].map((char,k)=>{
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="70" font-size="60" text-anchor="middle" fill="#0b5344">${char}</text></svg>`;
    return `<img alt="Orbit logo ${k+1}" style="--a:${k*45}deg" src="${o.logos[k]||'data:image/svg+xml,'+encodeURIComponent(svg)}">`;
  }).join('');
  const interactive=i===1&&!thumb;
  const config={kind:i,color:o.accent,speed:o.speed,model:o.model,ext:o.ext};
  const script=interactive?`<script>${window.objectRuntime.replace(/<\/script/gi,'<\\/script')}</script>`:'';
  const pictures=i===4?[4,3,0,2,5,1]:[i,(i+2)%6,(i+4)%6];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.brand)} — ${esc(o.title)}</title>
<style>
*{box-sizing:border-box}html{scroll-behavior:smooth;--paper:${o.bg};--ink:${o.ink};--accent:${o.accent};--period:${10/o.speed}s}
body{margin:0;background:var(--paper);color:var(--ink);font:16px Arial,sans-serif}
a,button{color:inherit;text-decoration:none;cursor:pointer}button{border:1px solid;background:none;border-radius:30px;padding:8px 16px}
header,.foot,footer{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:clamp(11px,1.2vw,18px);z-index:5}
header,.foot{position:absolute;left:4vw;right:4vw;top:4vh}header b{font-size:1.55em;letter-spacing:-.06em}header a{margin-left:auto}
.foot{top:auto;bottom:4vh}.foot a{border-bottom:1px solid;padding-bottom:4px}
.hero{position:sticky;top:0;isolation:isolate;height:100svh;overflow:hidden;display:flex;align-items:center;padding:4vw}
.copy{position:relative;z-index:2;max-width:52%;pointer-events:none}
h1,h2{font-family:${o.font},sans-serif;font-weight:${o.font==='Georgia'?400:700};letter-spacing:-.075em;line-height:.91;margin:0;overflow-wrap:anywhere;text-wrap:balance}
h1{font-size:clamp(32px,${o.title.length>30?5.5:9}vw,205px)}
p{font-size:clamp(15px,1.5vw,27px);line-height:1.4;max-width:34ch}
.visual{position:absolute;right:0;top:50%;width:min(61vw,89vh);aspect-ratio:1;translate:0 -50%}
.visual>img,canvas{position:absolute;width:100%;height:100%;object-fit:contain}
canvas{touch-action:none;cursor:grab}
.fallback{animation:drift var(--period) ease-in-out infinite alternate}
@keyframes drift{to{transform:rotate(21deg) scale(1.09)}}
@keyframes roll{to{rotate:360deg}}
@keyframes ticker{to{translate:-50%}}
.orbit{position:absolute;inset:3%;animation:roll calc(var(--period)*2.8) linear infinite;pointer-events:none}
.orbit img{position:absolute;top:50%;left:50%;width:11%;aspect-ratio:1;object-fit:contain;border-radius:50%;background:#fff;padding:1.3%;box-shadow:0 6px 12px #062d3420;transform:translate(-50%,-50%) rotate(var(--a)) translateX(413%) rotate(calc(-1 * var(--a)));pointer-events:auto}
.v0 main{height:205svh}.v0 .hero{background:radial-gradient(circle at 50% 55%,color-mix(in srgb,var(--accent) 28%,var(--paper)),var(--paper) 66%)}
.v0 .visual{width:min(86vw,103vh);right:50%;translate:50% -50%;transform:scale(calc(1 + var(--scroll)*1.7)) rotate(calc(var(--scroll)*100deg))}
.v0 .copy{max-width:100%;width:100%;text-align:center;translate:0 calc(var(--scroll)*-25vh)}
.v0 h1{font-size:13vw;font-weight:400;text-shadow:0 2px 30px #260f05a0}.v0 p{margin:2vh auto}
.v1 .hero{background:radial-gradient(ellipse at 70% 55%,white,transparent 46%),linear-gradient(32deg,var(--paper) 40%,color-mix(in srgb,var(--accent) 35%,var(--paper)))}
.v1 .copy{max-width:45%}.v1 h1{font-style:italic}.v1 .visual{right:1vw;width:min(54vw,82vh)}
.v2 h1{font-size:16vw;letter-spacing:-.095em;line-height:.8}.v2 .copy{max-width:70%}
.v2 .visual{z-index:3;right:-8vw;rotate:-25deg;filter:drop-shadow(-1vw 2vw 1vw #1113)}
.ticker{position:absolute;bottom:13%;left:0;display:flex;width:max-content;animation:ticker var(--period) linear infinite;background:var(--ink);color:var(--paper);font:bold 3vw Arial;z-index:4;padding:.3em 0}
.v2 .ticker span::first-letter{color:var(--accent)}.v2 .copy{top:-6%}.v2 p{display:none}
.v3 header{border-bottom:1px solid;padding-bottom:2vh}.v3 h1{font-size:12vw;font-style:italic}
.v3 .visual{right:6%;width:min(43vw,69vh);background:color-mix(in srgb,var(--accent) 38%,var(--paper));border-radius:50% 50% 0 0}
.v3 .copy{width:45%;padding-left:6%}.v3 .copy p{font-family:Georgia}
.v4 h1:after{content:"✳";color:var(--accent);font-size:.45em;vertical-align:top;margin-left:.25em}.v4 .copy{max-width:100%;position:absolute;top:16%;left:4vw}.v4 h1{font-size:8vw;font-weight:400}.v4 p{margin:.5em 0}
.v4 .visual{display:none}.track{position:absolute;display:flex;gap:1.2vw;left:0;bottom:13%;width:max-content;animation:ticker calc(var(--period)*2.5) linear infinite}
.track img{width:27vw;height:42vh;background:#ffffff12;object-fit:contain;border-radius:12px}
.v5 .copy{align-self:flex-end;margin-bottom:11vh;max-width:90%}.v5 h1{font-size:13vw;text-shadow:0 3px 45px #13045580}.v5 .visual{top:38%;right:8%;rotate:-24deg}
.v5 h1:after{content:'↗';font-size:.55em;color:var(--accent);vertical-align:top}
.details{padding:9vw 5vw;border-top:1px solid;display:grid;grid-template-columns:1fr 2fr;gap:4vw}
h2{font-size:7vw}.details small{font:14px monospace;text-transform:uppercase}
.collection{display:grid;grid-template-columns:repeat(3,1fr);gap:1vw;padding:0 4vw 6vw}
figure{margin:0;min-width:0}.collection img{display:block;width:100%;background:color-mix(in srgb,var(--ink) 7%,var(--paper));cursor:zoom-in;transition:scale .45s}
.collection img:hover{scale:.96}figcaption{padding:12px 0;font:13px monospace}
footer{border-top:1px solid;padding:4vw}dialog{padding:0;border:0;background:var(--paper);color:var(--ink);cursor:zoom-out}dialog img{display:block;width:min(80vh,90vw)}dialog::backdrop{background:#111c}
@media(max-width:650px) and (orientation:portrait){
.hero{display:block;padding:16vh 6vw 0;min-height:520px}.copy,.v1 .copy,.v3 .copy,.v2 .copy{max-width:100%;width:100%;padding:0;top:auto}
h1,.v3 h1,.v4 h1{font-size:14vw}.visual,.v1 .visual,.v3 .visual,.v5 .visual{width:min(87vw,46vh);top:64%;right:50%;translate:50% -50%}
.v0 .copy{top:25%}.v0 h1{font-size:17vw}.v0 .visual{top:47%}.v2 h1{font-size:21vw}.ticker{font-size:6vw}
.track img{width:65vw}.details,.collection{grid-template-columns:1fr}h2{font-size:12vw}.foot{font-size:10px}
}
@media(max-width:520px){.hero h1{font-size:min(14vw,8vh)}.hero .visual{top:65%}.copy p{font-size:14px}.v2 .ticker{bottom:11%}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;scroll-behavior:auto!important}}
</style></head><body class="v${i}" id="top"><main><section class="hero">
<header><b>${esc(o.brand)}</b><a href="#work">Explore ↓</a><button class="play" aria-pressed="false">Pause</button></header>
<div class="visual"><img class="fallback" alt="Featured artwork" src="${art(i)}">${interactive?'<canvas aria-label="Drag to rotate model"></canvas>':''}${i===1?`<div class="orbit">${logos}</div>`:''}</div>
<div class="copy"><h1>${esc(o.title)}</h1><p>${esc(o.subtitle)}</p></div>
${i===2?`<div class="ticker">${Array.from({length:6},()=>`<span>✳ &nbsp; ${esc(o.subtitle)} &nbsp;</span>`).join('')}</div>`:''}
${i===4?`<div class="track">${[...pictures,...pictures].map((k,j)=>`<img alt="Slide ${j%6+1}" src="${art(k)}">`).join('')}</div>`:''}
<div class="foot"><span class="hint">${i===1?'Drag to rotate':esc(o.section)}</span><a href="#work">01 / 02 &nbsp; ↓</a></div>
</section></main><section class="details" id="work"><small>${esc(o.section)}</small><div><h2>${esc(o.heading)}</h2><p>${esc(o.body)}</p></div></section>
<div class="collection">${pictures.map((k,j)=>`<figure><img alt="Artwork ${j+1}" src="${art(k)}"><figcaption>0${j+1} / ${['Flare','Orbit','Signal','Petal','Weave','Fold'][k]}</figcaption></figure>`).join('')}</div>
<footer><b>${esc(o.brand)}</b><a href="#top">Back to top ↑</a></footer><dialog><img alt="Enlarged artwork"></dialog>
${thumb?'':script+`<script>(${storyRuntime})(${jsonForScript(config)})</script>`}</body></html>`;
}

// ---- The Templates tab ----
(()=>{
  const drafts=new Map();
  const font=['Arial','Georgia','Impact','Courier New','Verdana','Times New Roman'], paces=[.25,.5,1,1.5,2,3];
  VIEW_BANNERS.templates=['Templates','Start from a finished page. It opens in Studio, where you change the words, colours, pace and pictures, then download it.'];
  async function loadTemplateAssets(i=-1){
    try{await loadArt();if(i===1)await loadRuntime();return true}
    catch{toast('Templates could not load. Check your connection.');return false}
  }
  async function openStory(i){
    if(!await loadTemplateAssets(i))return;
    const o=newStory(i);
    const s=drafts.get(i)||{id:newId(),name:o.name,live:true,story:o,originalPage:storyPage(o)};
    drafts.set(i,s);
    state.current=s;
    dockedFor=undefined;dock();await setView('studio');dockedFor=state.model;
    $('mName').textContent=s.name;$('mInfo').textContent=s.story.category+' · Kept until you close this tab. Download to keep it.';
    setModalDoc(renderPage(null,s),s);$('rkEdit').click();
  }

  // A page that runs its own code (from the Easy editor) opens in Studio as it is, scripts and all, like a template
  window.openInStudio=async function(s,info){
    if(docked())_close();
    state.current=s;
    dockedFor=undefined;dock();await setView('studio');dockedFor=state.model;
    $('mName').textContent=s.name;$('mInfo').textContent=info;
    setModalDoc(renderPage(null,s),s);
  };

  // ---- A template opens in the Studio tab ----
  // The full preview and its editor are docked into #studioView instead of floating over the page. Closing it (×, or
  // ← Templates) puts the preview back where it was; any other preview (a style in Explore) undocks it first.
  const modal=$('modal');
  let dockedFor;   // the site that was open when the template was: a different one takes Studio over
  function dock(){modal.classList.add('docked');modal.hidden=false;document.body.style.overflow='';$('studioView').replaceChildren(modal)}
  function undock(){if(!modal.classList.contains('docked'))return false;modal.classList.remove('docked');document.body.append(modal);return true}
  const docked=()=>modal.classList.contains('docked')&&!modal.hidden;
  const _close=closeModal, _open=openModal, _studio=renderStudio;
  closeModal=function(){_close();if(undock()&&state.view==='studio')renderGrid()};
  openModal=function(s){undock();return _open(s)};
  $('mClose').onclick=()=>closeModal();
  $('modal').onclick=e=>{if(e.target===modal&&!modal.classList.contains('docked'))closeModal()};
  // Studio: the docked template, or, with no site yet, ways to start
  renderStudio=function(){
    const box=$('studioView');
    if(docked()&&dockedFor!==undefined&&state.model!==dockedFor){_close();undock()}
    if(docked()){$('banner').innerHTML='';if(modal.parentElement!==box)box.replaceChildren(modal);return}
    if(!state.model){
      box.innerHTML=`<div class="bx-panel st-start"><h3>Nothing open in Studio yet</h3><p>Bring your own site, or start from a finished page.</p>
        <div class="st-start-acts"><button type="button" class="primary" data-go="all">Paste my site</button><button type="button" class="ghost" data-go="templates">Start from a template</button><button type="button" class="ghost" data-go="edit">Open the Easy editor</button></div></div>`;
      box.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{setView(b.dataset.go);if(b.dataset.go==='all')setTimeout(()=>$('src').focus(),300)});
      return;
    }
    return _studio.apply(this,arguments);
  };
  VIEWS.studio=()=>renderStudio();
  // leaving Studio empties it; a docked template waits there instead (the tab hides it)
  const _park=parkStudio;parkStudio=function(){if(modal.classList.contains('docked'))return;return _park.apply(this,arguments)};

  // cards: the same look as a style in Explore
  const fit=new ResizeObserver(entries=>entries.forEach(({target,contentRect})=>target.style.setProperty('--s',contentRect.width/1200)));
  function card(name,note,thumb,open,cls=''){
    const el=document.createElement('article');
    el.className='tile tpl '+cls;
    el.innerHTML=`<div class="thumb" role="button" tabindex="0" aria-label="${esc(name)}">${thumb}<div class="hov"><span>${cls?'Choose a file':'Use this template'}</span></div></div>
      <div class="meta"><div class="txt"><h3>${esc(name)}</h3><p>${esc(note)}</p></div></div>`;
    const th=el.querySelector('.thumb');
    th.onclick=open;
    th.onkeydown=e=>{if(e.target===th&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open()}};
    fit.observe(th);
    return el;
  }
  let building=null;
  async function build(view){
    if(!await loadTemplateAssets())return;
    view.replaceChildren(...storyLibrary.map(([name,category],i)=>{
      const el=card(name,category,'<iframe tabindex="-1" sandbox title=""></iframe>',()=>openStory(i));
      const f=el.querySelector('iframe');f.title=name+' preview';f.srcdoc=storyPage(newStory(i),true);
      return el;
    }),card('Your own HTML file','Opens in the Easy editor, where you change its words, pictures and colours while it plays',
      `<div class="tpl-own">${ic('plus')}<span>Choose a file</span></div>`,()=>window.easyEditor?easyEditor.pickFile():$('rkFile').click(),'own'));
  }
  VIEWS.templates=()=>{
    const view=$('templatesView');
    if(!view.childElementCount&&!building){
      view.innerHTML='<div class="empty">Loading templates…</div>';
      building=build(view).then(()=>{if(!view.querySelector('.tile'))view.innerHTML='<div class="empty">Templates could not load. Open this tab again to retry.</div>'}).finally(()=>building=null);
    }
  };

  // the link on the landing page, and #templates (templates.html sends people here)
  const go=()=>{history.replaceState(null,'',location.pathname+location.search);setView('templates')};
  $('landTemplates').onclick=e=>{e.preventDefault();setView('templates')};
  if(location.hash==='#templates')go();
  addEventListener('hashchange',()=>{if(location.hash==='#templates')go()});

  // the editor's Template group
  const fields=document.createElement('div');
  fields.id='rkStory';
  fields.innerHTML=`<button type="button" class="ghost" id="storyBack">← Templates</button>
  <div class="rk-grid">
    <label class="rk-f span2">Brand<input type="text" id="storyBrand"></label>
    <label class="rk-f span2">Headline<input type="text" id="storyTitle"></label>
    <label class="rk-f">Headline font<select id="storyFont">${font.map(f=>`<option>${f}</option>`).join('')}</select></label>
    <label class="rk-f">Pace<select id="storySpeed">${paces.map(r=>`<option value="${r}">${r}×</option>`).join('')}</select></label>
    <div class="rk-swatches span2">
      <label class="rk-f">Paper<input type="color" id="storyBg"></label>
      <label class="rk-f">Ink<input type="color" id="storyInk"></label>
      <label class="rk-f">Accent<input type="color" id="storyAccent"></label>
    </div>
    <label class="rk-f span2" id="storyModelWrap">3D model (OBJ or GLB)<input type="file" id="storyModel" accept=".obj,.glb"></label>
  </div>
  <div class="rk-acts"><button type="button" class="primary" id="storyApply">Update design</button><button type="button" class="ghost" id="storyRestore">Reset design</button></div>`;
  $('rkTemplate').append(fields);
  const bindings={brand:'Brand',title:'Title',font:'Font',bg:'Bg',ink:'Ink',accent:'Accent',speed:'Speed'};
  function sync(){
    const o=state.current?.story;
    $('rkTemplate').hidden=!o;if(!o)return;
    $('rkMode').value=o.i===0?'scroll':'seek';
    for(const [key,id] of Object.entries(bindings))$('story'+id).value=o[key];
    $('storyModelWrap').hidden=o.i!==1;
    $('storyModel').value='';
  }
  $('rkEdit').addEventListener('click',sync);
  $('storyBack').onclick=()=>{closeModal();setView('templates')};
  async function update(s,o){
    if(!await loadTemplateAssets(o.i))return;
    if(state.current!==s||$('modal').hidden)return;
    s.story=o;s.originalPage=storyPage(o);
    setModalDoc(renderPage(null,s),s);$('rkEdit').click();
  }
  $('storyRestore').onclick=()=>update(state.current,newStory(state.current.story.i));
  $('storyApply').onclick=async()=>{
    const s=state.current,o={...s.story};
    for(const [key,id] of Object.entries(bindings))o[key]=$('story'+id).value;
    o.speed=Number(o.speed);
    if(!paces.includes(o.speed))o.speed=1;
    const file=$('storyModel').files[0];
    if(file&&o.i===1){
      const data=await file.arrayBuffer();
      o.ext=file.name.toLowerCase().split('.').pop();
      if(o.ext==='glb'?new DataView(data).byteLength<12||new DataView(data).getUint32(0,true)!==0x46546c67:o.ext!=='obj'||!/^v\s/m.test(new TextDecoder().decode(data)))return toast('Choose a binary GLB or an OBJ with vertices.');
      const bytes=new Uint8Array(data);
      let raw='';
      for(let j=0;j<bytes.length;j+=8192)raw+=String.fromCharCode(...bytes.subarray(j,j+8192));
      o.model=btoa(raw);
    }
    if(s===state.current&&!$('modal').hidden)await update(s,o);
  };
})();
