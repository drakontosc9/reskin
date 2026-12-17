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
  const art=k=>objectArt[k%6];
  const logos=['✦','◉','✳','◒','✚','↗','✿','◆'].map((char,k)=>{
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="70" font-size="60" text-anchor="middle" fill="#0b5344">${char}</text></svg>`;
    return `<img alt="Orbit logo ${k+1}" style="--a:${k*45}deg" src="${o.logos[k]||'data:image/svg+xml,'+encodeURIComponent(svg)}">`;
  }).join('');
  const interactive=i===1&&!thumb;
  const config={kind:i,color:o.accent,speed:o.speed,model:o.model,ext:o.ext};
  const script=interactive?`<script>${objectRuntime.replace(/<\/script/gi,'<\\/script')}</script>`:'';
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

(()=>{
  const dialog=document.createElement('dialog');
  dialog.id='storyGallery';
  dialog.innerHTML=`<div class="sgHead"><b>reskin　/　Templates</b><button aria-label="Close templates">✕</button></div>
  <div class="sgIntro"><h2>Stories in motion<span>.</span></h2><p>Choose a starting point. Replace the artwork, set the pace and make it yours.</p></div>
  <div class="sgCards"></div>`;
  const style=document.createElement('style');
  style.textContent=`
  #storyGallery{width:min(1380px,96vw);max-width:none;height:94dvh;max-height:none;border:0;padding:0 3vw 4vw;border-radius:22px;background:#f8f7f4;color:#19191b;font:15px Arial,sans-serif}
  #storyGallery::backdrop{background:#101014ae;backdrop-filter:blur(9px)}
  #storyGallery .sgHead,#storyGallery .sgIntro,#storyGallery .sgLabel{display:flex;align-items:center;justify-content:space-between;gap:16px}
  #storyGallery .sgHead{position:sticky;top:0;background:inherit;z-index:1;border-bottom:1px solid #dcdcd8;padding:14px 0;font-size:17px;letter-spacing:-.6px}
  #storyGallery button{border:0;color:inherit;background:none;padding:0;text-align:left;cursor:pointer;font:inherit}
  #storyGallery .sgHead button{border:1px solid #ccc;border-radius:50%;width:34px;height:34px;text-align:center}
  #storyGallery h2{font:500 clamp(38px,5.4vw,84px)/1 Arial;letter-spacing:-.08em;margin:0}
  #storyGallery h2 span{color:#ff5934}
  #storyGallery .sgIntro{margin:3vw 0;flex-wrap:wrap}
  #storyGallery p{max-width:300px;line-height:1.45;color:#595959;margin:0}
  #storyGallery .sgCards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(350px,100%),1fr));gap:26px 18px}
  #storyGallery .sgPreview{display:block;position:relative;overflow:hidden;aspect-ratio:1.6;border-radius:12px}
  #storyGallery iframe{border:0;pointer-events:none;width:1200px;height:750px;transform-origin:top left}
  #storyGallery .sgLabel{margin-top:12px;font-size:18px;letter-spacing:-.5px}
  #storyGallery small{display:block;font:13px Arial;color:#656562;margin-top:3px}
  #storyGallery .sgLabel i{font:20px Arial;border-radius:50%;padding:6px 10px;background:#e9e8e4}
  #storyGallery button:is(:hover,:focus-visible) i{color:white;background:#3824d3}
  #storyGallery button:hover .sgPreview{outline:3px solid #3824d3;outline-offset:2px}
  #rkStory:not([hidden]){display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-bottom:9px;margin-bottom:8px;border-bottom:1px solid #444}
  #rkStory label{display:flex;align-items:center;gap:5px}
  #rkStory input[type=color]{width:38px}
  #rkStory input[type=file]{width:176px}
  #rkStory input[type=text]{width:160px}
  #rkStory button{background:#5d46db}
  #storyTab{font-size:14px;padding:6px 10px;font-weight:600;white-space:nowrap}
  @media(max-width:760px){#storyTab{font-size:12px;padding:5px}}
  `;
  document.head.append(style);document.body.append(dialog);
  const drafts=new Map();
  function openStory(i){
    dialog.close();
    const o=newStory(i);
    const s=drafts.get(i)||{id:newId(),name:o.name,live:true,story:o,originalPage:storyPage(o)};
    drafts.set(i,s);
    state.current=s;
    $('modal').hidden=false;document.body.style.overflow='hidden';
    $('mName').textContent=s.name;$('mInfo').textContent=s.story.category+' · Download to keep changes';
    setModalDoc(renderSite(null,s),s);$('rkEdit').click();
  }
  const resize=new ResizeObserver(entries=>entries.forEach(({target,contentRect})=>{
    target.firstChild.style.transform=`scale(${contentRect.width/1200})`;
  }));
  dialog.querySelector('button').onclick=()=>dialog.close();
  function gallery(){
    if(!dialog.querySelector('iframe')){
      storyLibrary.forEach(([name,category],i)=>{
        const b=document.createElement('button');
        b.innerHTML=`<span class="sgPreview"><iframe tabindex="-1" sandbox title="${name} preview"></iframe></span><span class="sgLabel"><span>${name}<small>${category}</small></span><i>↗</i></span>`;
        b.querySelector('iframe').srcdoc=storyPage(newStory(i),true);
        dialog.querySelector('.sgCards').append(b);
        resize.observe(b.firstChild);b.onclick=()=>openStory(i);
      });
    }
    dialog.showModal();
  }
  for(const [id,anchor,cls] of [['storyTab','tabs','ghost'],['storyHome','landSample','land-sample']]){
    const b=document.createElement('button');b.id=id;b.className=cls;b.textContent='Templates';b.onclick=gallery;
    $(anchor).before(b);
  }
  if(location.hash==='#templates')gallery();
  addEventListener('hashchange',()=>{if(location.hash==='#templates'&&!dialog.open)gallery()});
  const fields=document.createElement('div');
  fields.id='rkStory';fields.hidden=true;$('rkMotion').prepend(fields);
  fields.innerHTML=`<button id="storyBack">← Templates</button>
  <input type="text" id="storyBrand" aria-label="Brand" title="Brand">
  <input type="text" id="storyTitle" aria-label="Headline" title="Headline">
  <select id="storyFont" aria-label="Headline font">${['Arial','Georgia','Impact','Courier New','Verdana','Times New Roman'].map(f=>`<option>${f}</option>`).join('')}</select>
  <label>Paper<input type="color" id="storyBg"></label><label>Ink<input type="color" id="storyInk"></label><label>Accent<input type="color" id="storyAccent"></label>
  <label>Pace<select id="storySpeed">${[.25,.5,1,1.5,2,3].map(r=>`<option value="${r}">${r}×</option>`).join('')}</select></label>
  <label id="storyModelWrap">Model<input type="file" id="storyModel" accept=".obj,.glb"></label>
  <button id="storyApply">Update design</button><button id="storyRestore">Reset design</button>`;
  const bindings={brand:'Brand',title:'Title',font:'Font',bg:'Bg',ink:'Ink',accent:'Accent',speed:'Speed'};
  function sync(){
    const o=state.current?.story;
    fields.hidden=!o;if(!o)return;
    $('rkMode').value=o.i===0?'scroll':'seek';
    for(const [key,id] of Object.entries(bindings))$('story'+id).value=o[key];
    $('storyModelWrap').hidden=o.i!==1;
    $('storyModelWrap').style.display=o.i===1?'flex':'none';
    $('storyModel').value='';
  }
  $('rkEdit').addEventListener('click',sync);
  $('storyBack').onclick=()=>{closeModal();gallery()};
  function update(s,o){
    s.story=o;s.originalPage=storyPage(o);
    setModalDoc(renderSite(null,s),s);$('rkEdit').click();
  }
  $('storyRestore').onclick=()=>update(state.current,newStory(state.current.story.i));
  $('storyApply').onclick=async()=>{
    const s=state.current,o={...s.story};
    for(const [key,id] of Object.entries(bindings))o[key]=$('story'+id).value;
    o.speed=Number(o.speed);
    if(![.25,.5,1,1.5,2,3].includes(o.speed))o.speed=1;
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
    if(s===state.current&&!$('modal').hidden)update(s,o);
  };
})();
