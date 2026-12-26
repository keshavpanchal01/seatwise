/* Cutoff, Cutoffs Ladder, Demand and Branch Analysis pages. Demand and Branch Analysis are Premium. */
(()=>{
"use strict";
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-IN');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

const cmp=(a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'})||(a<b?-1:a>b?1:0);
const sortNames=arr=>[...arr].sort(cmp);
const disp=s=>String(s).replace(/NBEMS/gi,'DNB');   // display only: NBEMS is shown as DNB

/* ================= DATA: every figure is worked out on the server; this page only draws it ================= */
let DS=null;   // {quotas,cats,mcourses}: the names used by the filters
const GOT=new Map(),PENDING=new Map();
let session=0;
function getJSON(path){
  return fetch('/api'+path,{cache:'no-store',credentials:'same-origin'}).then(r=>r.json().catch(()=>({})).then(j=>{
    if(!r.ok){const e=new Error(j.error||'Request failed ('+r.status+')');e.status=r.status;throw e;}
    return j;
  }),()=>{throw new Error('Could not reach the server. Check your connection.');});
}
/* Returns the answer if it is already here; otherwise asks for it and calls redraw when it arrives. */
function need(path,redraw){
  if(GOT.has(path)){$('x-msg').hidden=true;return GOT.get(path);}
  if(!PENDING.has(path)){
    const s=session;
    PENDING.set(path,getJSON(path).then(j=>{if(s!==session)return;GOT.set(path,j);PENDING.delete(path);$('x-msg').hidden=true;redraw();})
      .catch(e=>{if(s!==session)return;PENDING.delete(path);
        if(e.status===401||e.status===403){premium=false;markLocks();toolRoute();}
        else say('err',e.message);}));
    say('','Loading data…');
  }
  return null;
}
const sel=(set,arr)=>arr.map((v,i)=>set.has(v)?i:-1).filter(i=>i>=0).join(',');

/* ================= PREMIUM LOCK (display only; the server enforces it) ================= */
let premium=false,userKnown=false;
const LOCKED_VIEWS={u10k:'Branch Analysis',demand:'Demand'};
function markLocks(){
  document.querySelectorAll('.navmenu a[href="#analysis"],.navmenu a[href="#demand"]').forEach(a=>{
    let tag=a.querySelector('.premium-tag');
    if(premium){if(tag)tag.remove();return;}
    if(!tag){tag=document.createElement('span');tag.className='premium-tag';tag.textContent='🔒 Premium';a.appendChild(tag);}
  });
}
function showLock(v){
  const lock=$('x-lock');
  lock.hidden=!v;
  if(!v)return;
  const was=(window.SEATWISE_CONFIG||{}).SHOW_REFERENCE_PRICE!==false?'<s class="was">₹999</s> ':'';
  lock.innerHTML=`<h2>🔒 ${LOCKED_VIEWS[v]} is a Premium feature</h2><p>One payment unlocks Branch Analysis, Demand and the full institute list.</p><a class="btn" href="#premium">Unlock Premium ${was}₹499</a>`;
}
window.addEventListener('sw:user',e=>{
  userKnown=true;
  const changed=premium!==e.detail.premium;
  premium=e.detail.premium;
  if(changed||!e.detail.signedIn){               // forget anything fetched under the previous account
    session++;GOT.clear();PENDING.clear();
    ['u-out','d-box','d-fbox'].forEach(id=>{$(id).innerHTML='';});
    $('d-card').hidden=$('d-fav').hidden=true;
  }
  markLocks();
  if(!$('tools').hidden)show(view);
});

/* ================= STATE (by name, survives re-upload) ================= */
const T={q:new Set(),c:new Set(),courses:new Set(),pick:new Map()};          // courses keyed "M|NAME"

function chips(el,labels,isOn,toggle){
  el.innerHTML='';
  labels.forEach((label,i)=>{
    const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=label;
    b.setAttribute('aria-pressed',isOn(i));
    b.onclick=()=>{toggle(i);b.setAttribute('aria-pressed',isOn(i));};
    el.appendChild(b);
  });
}
/* Same buttons as chips(), but only the indices in `main` are shown as buttons; the rest go in a multi-select dropdown (optionally searchable). */
function gchips(el,labels,isOn,toggle,main,moreLabel,search){
  const mainSet=new Set(main),rest=labels.map((_,i)=>i).filter(i=>!mainSet.has(i));
  if(!rest.length||!main.length){chips(el,labels,isOn,toggle);return;}
  el.innerHTML='';
  const mk=(parent,i)=>{
    const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=labels[i];
    b.setAttribute('aria-pressed',isOn(i));
    b.onclick=()=>{toggle(i);b.setAttribute('aria-pressed',isOn(i));refresh();};
    parent.appendChild(b);return b;
  };
  main.forEach(i=>mk(el,i));
  const dd=document.createElement('div');dd.className='dd';
  const trig=document.createElement('button');trig.type='button';trig.className='chip';trig.setAttribute('aria-haspopup','true');trig.setAttribute('aria-expanded','false');
  const menu=document.createElement('div');menu.className='ddm';menu.hidden=true;
  let inp=null;const items=[];
  if(search){inp=document.createElement('input');inp.type='search';inp.className='ddsearch';inp.placeholder='Search…';inp.setAttribute('aria-label','Search '+moreLabel);menu.appendChild(inp);}
  rest.forEach(i=>items.push({i,b:mk(menu,i)}));
  const none=document.createElement('div');none.className='ddnone';none.textContent='No match';none.hidden=true;menu.appendChild(none);
  function refresh(){const n=rest.filter(isOn).length;trig.textContent=moreLabel+(n?' · '+n:'');trig.setAttribute('aria-pressed',n>0);}
  function filter(){const q=inp.value.trim().toLowerCase();let any=false;items.forEach(x=>{const m=!q||labels[x.i].toLowerCase().includes(q);x.b.hidden=!m;if(m)any=true;});none.hidden=any;}
  if(inp)inp.oninput=filter;
  trig.onclick=()=>{
    const open=menu.hidden;closeMenus();
    if(open){menu.hidden=false;trig.setAttribute('aria-expanded','true');menu.style.left='';menu.style.right='';
      const r=menu.getBoundingClientRect();if(r.right>innerWidth-8){menu.style.left='auto';menu.style.right='0';}
      if(inp){inp.value='';filter();inp.focus({preventScroll:true});}}
  };
  refresh();dd.append(trig,menu);el.appendChild(dd);
}
function closeMenus(){
  document.querySelectorAll('.ddm').forEach(m=>{m.hidden=true;const t=m.previousElementSibling;if(t)t.setAttribute('aria-expanded','false');});
}
document.addEventListener('click',e=>{if(!e.target.closest('.dd'))closeMenus();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenus();closeNav();}});
/* groupings used by the Quota / Category / Speciality rows */
const quotaMain=SQ=>['All India','DNB Quota'].map(x=>SQ.indexOf(x)).filter(i=>i>=0);
const catMain=SC=>SC.map((x,i)=>i).filter(i=>!/pwd/i.test(SC[i]));
const ckey=c=>c.t+'|'+c.n;

/* ================= CUTOFF VIEW ================= */
function courseIdsOf(t,mg){return (mg?DS.mcourses:DS.courses).map((c,i)=>({c,i})).filter(x=>x.c.t===t).sort((a,b)=>cmp(a.c.n,b.c.n));}
function buildCutoff(){
  const ds=DS;
  const SQ=sortNames(ds.quotas),SC=sortNames(ds.cats);
  gchips($('t-q'),SQ,i=>T.q.has(SQ[i]),i=>{T.q.has(SQ[i])?T.q.delete(SQ[i]):T.q.add(SQ[i]);renderCutoff();},quotaMain(SQ),'Other Quotas',false);
  gchips($('t-c'),SC,i=>T.c.has(SC[i]),i=>{T.c.has(SC[i])?T.c.delete(SC[i]):T.c.add(SC[i]);renderCutoff();},catMain(SC),'PwD',false);
  for(const [t,el] of [['M','t-m'],['D','t-d']]){
    const L=courseIdsOf(t,true);
    gchips($(el),L.map(x=>x.c.n),j=>T.courses.has(ckey(L[j].c)),j=>{const k=ckey(L[j].c);T.courses.has(k)?T.courses.delete(k):T.courses.add(k);renderCutoff();},L.map((_,j)=>j).slice(0,6),'More specialties',true);
  }
  renderCutoff();
}
function renderCutoff(){
  const ds=DS;
  $('t-qc').textContent=T.q.size+' selected';$('t-cc').textContent=T.c.size+' selected';
  for(const [t,id] of [['M','t-mc'],['D','t-dc']]){const L=courseIdsOf(t,true);$(id).textContent=L.filter(x=>T.courses.has(ckey(x.c))).length+' / '+L.length+' selected';}
  const out=$('t-out');
  const qs=sel(T.q,ds.quotas),cs=sel(T.c,ds.cats);
  const picked=ds.mcourses.map((c,i)=>({c,i})).filter(x=>T.courses.has(ckey(x.c)));
  if(!qs||!cs||!picked.length){out.innerHTML='';return;}
  const got=need(`/ranks/cutoff?q=${qs}&c=${cs}&s=${picked.map(x=>x.i).join(',')}`,()=>{if(view==='cutoff')renderCutoff();});
  if(!got)return;
  const res=new Map(got.courses.map(x=>[x.i,x]));
  const sig=qs+'|'+cs;TOP=[];
  const tags=a=>[...a].map(x=>`<span class="tag">${esc(x)}</span>`).join('');
  let html=`<div class="sumrow"><div><b>Quota</b>${tags([...T.q].filter(x=>ds.quotas.includes(x)).sort(cmp))}</div><div><b>Category</b>${tags([...T.c].filter(x=>ds.cats.includes(x)).sort(cmp))}</div></div><div class="cards">`;
  for(const {c,i} of picked){
    const d=res.get(i),r=d&&d.top.length?{max:d.top[0].rank,cnt:d.cnt,hits:d.top[0].hits}:null;
    const type=c.t==='M'?'MD / MS / DNB':'DIPLOMA';
    html+=`<div class="card"><div class="chead"><span class="tag r">${type}</span><h3>${esc(c.n)}</h3></div>`;
    if(!r){html+=`<div class="lab">Closing rank</div><div class="big none">No Data Available</div></div>`;continue;}
    html+=`<div class="lab">Closing rank</div><div class="big">${fmt(r.max)}</div>`;
    html+=`<div class="lab">Allotted institute${r.hits.length>1?'s':''}</div>`;
    for(const h of r.hits)html+=recHTML(h);
    const nx=d.top.slice(1);
    if(nx.length){
      const ti=TOP.length;TOP.push({key:ckey(c),sig,list:nx});
      html+=`<div class="lab">Next ${nx.length} highest allotted rank${nx.length===1?'':'s'}</div><div class="rkrow" data-ti="${ti}">`+nx.map((x,j)=>`<button type="button" class="rk" data-j="${j}" aria-pressed="false">${fmt(x.rank)}</button>`).join('')+`</div><div class="rkdet" hidden></div>`;
    }
    html+=`<div class="sub">${fmt(r.cnt)} matching allotment${r.cnt===1?'':'s'}</div></div>`;
  }
  out.innerHTML=html+'</div>';
  out.querySelectorAll('.rkrow').forEach(row=>{
    const t=TOP[+row.dataset.ti],p=T.pick.get(t.key);
    if(p&&p.sig===t.sig){const j=t.list.findIndex(x=>x.rank===p.rank);if(j>=0)openRank(row,t,j);}
  });
}
let TOP=[];
function recHTML(h){
  return `<div class="rec"><div class="inst">${esc(h[0])}</div><dl class="kv"><dt>Course</dt><dd>${esc(disp(h[1]))}</dd><dt>Quota</dt><dd>${esc(h[2])}</dd><dt>Category</dt><dd>${esc(h[3])}</dd></dl></div>`;}
function openRank(row,t,j){
  const x=t.list[j],det=row.nextElementSibling;
  row.querySelectorAll('.rk').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.j===j));
  det.innerHTML=`<div class="lab">Rank ${fmt(x.rank)} · Allotted institute${x.hits.length>1?'s':''}</div>`+x.hits.map(recHTML).join('');
  det.hidden=false;
}
$('t-out').addEventListener('click',e=>{
  const b=e.target.closest('.rk');if(!b)return;
  const row=b.closest('.rkrow'),t=TOP[+row.dataset.ti],j=+b.dataset.j;
  if(b.getAttribute('aria-pressed')==='true'){
    b.setAttribute('aria-pressed','false');row.nextElementSibling.hidden=true;row.nextElementSibling.innerHTML='';T.pick.delete(t.key);
  }else{openRank(row,t,j);T.pick.set(t.key,{sig:t.sig,rank:t.list[j].rank});}
});

/* ================= bulk buttons ================= */
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');if(!b||!DS)return;
  const [v,w,m]=b.dataset.a.split('-'),on=m==='all',ds=DS;
  const setAll=(set,arr)=>{on?arr.forEach(x=>set.add(x)):arr.forEach(x=>set.delete(x));};
  if(v==='t'){
    if(w==='q')setAll(T.q,ds.quotas);else if(w==='c')setAll(T.c,ds.cats);
    else setAll(T.courses,courseIdsOf(w==='m'?'M':'D',true).map(x=>ckey(x.c)));
    buildCutoff();
  }
});

/* ================= views and navigation ================= */
const ROUTES={cutoff:'cutoff',ladder:'ladder',demand:'demand',analysis:'u10k'};
const TITLES={cutoff:'Cutoff',ladder:'Cutoffs Ladder',u10k:'Branch Analysis',demand:'Demand'};
let view='cutoff';
function show(v){
  view=v;
  const locked=!!LOCKED_VIEWS[v]&&!premium;
  $('v-cutoff').hidden=v!=='cutoff';$('v-ladder').hidden=v!=='ladder';$('v-u10k').hidden=v!=='u10k'||locked;$('v-demand').hidden=v!=='demand'||locked;
  $('h-word').textContent=v==='demand'?'demand':v==='u10k'?'branch analysis':v==='ladder'?'ladder':'cutoff';
  showLock(locked&&userKnown?v:null);
  if(locked){$('x-msg').hidden=true;if(!userKnown)say('','Checking your membership…');return;}
  if(!DS){loadMeta();return;}
  if(v==='u10k'){showU10k();return;}
  if(v==='demand'){showDemand();return;}
  if(v==='cutoff')renderCutoff();else renderLadder();
}
function closeNav(){
  document.querySelectorAll('.navfly,.navmenu').forEach(m=>{m.hidden=true;});
  document.querySelectorAll('.navbtn').forEach(b=>b.setAttribute('aria-expanded','false'));
}
document.querySelectorAll('.navbtn').forEach(b=>b.addEventListener('click',e=>{
  e.preventDefault();
  e.stopPropagation();
  const m=b.nextElementSibling;if(!m)return;
  const open=m.hidden;
  closeNav();
  if(open){m.hidden=false;b.setAttribute('aria-expanded','true');}
}));
document.addEventListener('click',e=>{
  if(!e.target.closest('.navdd')) closeNav();
});
document.querySelectorAll('.fly-card').forEach(a=>a.addEventListener('click',e=>{
  const href=a.getAttribute('href')||'';
  if(!href.startsWith('#')) return;
  e.preventDefault();
  closeNav();
  if(location.hash!==href) location.hash=href;
  else toolRoute();
}));
/* Runs after the site's own router, which shows Home for any address it does not know. */
function toolRoute(){
  const h=location.hash.replace(/^#/,''),v=Object.prototype.hasOwnProperty.call(ROUTES,h)?ROUTES[h]:null;
  closeNav();closeMenus();
  $('tools').hidden=!v;
  const cutoffsBtn=$('nav-cutoffs'), insightsBtn=$('nav-analysis');
  if(cutoffsBtn) cutoffsBtn.classList.toggle('active',v==='cutoff'||v==='ladder');
  if(insightsBtn) insightsBtn.classList.toggle('active',v==='demand'||v==='u10k');
  if(!v)return;
  $('home').hidden=true;$('nav-home').classList.remove('active');
  document.title=TITLES[v]+' — Seatwise';
  show(v);
}
window.addEventListener('hashchange',toolRoute);

/* ================= LADDER VIEW =================
   One scatter plot with every speciality as its own point: closing rank (same calculation and merged speciality grouping as the Cutoff page)
   for the selected Quota x Category. Quota and Category start from the same defaults as the Cutoff page and keep their own selection. */
const LS={get(k){try{const a=JSON.parse(localStorage.getItem(k));return Array.isArray(a)?a.filter(x=>typeof x==='string'):[];}catch(e){return [];}},set(k,s){try{localStorage.setItem(k,JSON.stringify([...s]));}catch(e){}}};   // custom lists are saved in this browser only
const L={q:new Set(),c:new Set(),init:false,fav:new Set(LS.get('seatwise_ladder_fav'))};   // fav = favourite specialities, keyed "M|NAME" (no duplicates, kept across filter changes)
const lNiceMax=v=>{const p=Math.pow(10,Math.floor(Math.log10(v)));for(const m of [1,1.5,2,2.5,3,4,5,6,8,10])if(m*p>=v)return m*p;return 10*p;};
const lNiceStep=(range,target)=>{const raw=range/target,p=Math.pow(10,Math.floor(Math.log10(raw)));for(const m of [1,2,2.5,5,10])if(m*p>=raw)return m*p;return 10*p;};
const lK=n=>n===0?'0':n>=1000?(n/1000)+'K':String(n);
function lEl(n,a,p){const e=document.createElementNS('http://www.w3.org/2000/svg',n);for(const k in a)e.setAttribute(k,a[k]);if(p)p.appendChild(e);return e;}
function buildLadder(){
  const ds=DS;if(!ds)return;
  const SQ=sortNames(ds.quotas),SC=sortNames(ds.cats);
  if(!L.init){
    L.q.add(ds.quotas.includes('All India')?'All India':SQ[0]);L.c.add(ds.cats.includes('Open')?'Open':SC[0]);
    L.init=true;
  }
  const keep=(set,arr)=>{for(const v of [...set])if(!arr.includes(v))set.delete(v);};
  keep(L.q,ds.quotas);keep(L.c,ds.cats);
  gchips($('l-q'),SQ,i=>L.q.has(SQ[i]),i=>{L.q.has(SQ[i])?L.q.delete(SQ[i]):L.q.add(SQ[i]);renderLadder();},quotaMain(SQ),'Other Quotas',false);
  gchips($('l-c'),SC,i=>L.c.has(SC[i]),i=>{L.c.has(SC[i])?L.c.delete(SC[i]):L.c.add(SC[i]);renderLadder();},catMain(SC),'PwD',false);
  renderLadder();
}
function renderLadder(){
  if(!DS||$('v-ladder').hidden)return;
  const ds=DS;
  $('l-qc').textContent=L.q.size+' selected';$('l-cc').textContent=L.c.size+' selected';
  const card=$('l-card'),box=$('l-box'),fav=$('l-fav');$('l-tip').classList.remove('on');$('l-ftip').classList.remove('on');
  const qs=sel(L.q,ds.quotas),cs=sel(L.c,ds.cats);
  if(!qs||!cs){card.hidden=true;fav.hidden=true;box.innerHTML='';return;}
  const got=need(`/ranks/ladder?q=${qs}&c=${cs}`,()=>{if(view==='ladder')renderLadder();});
  if(!got)return;
  card.hidden=false;
  const qn=[...L.q].filter(x=>ds.quotas.includes(x)).sort(cmp),cn=[...L.c].filter(x=>ds.cats.includes(x)).sort(cmp);
  const pts=got.points.map(r=>{const c=ds.mcourses[r.i];return {key:ckey(c),name:c.t==='D'?c.n+' · Diploma':c.n,t:c.t,max:r.max,cnt:r.cnt};});
  if(!pts.length){box.innerHTML='<div class="nodata">No Data Available</div>';fav.hidden=true;return;}
  pts.sort((a,b)=>a.max-b.max||cmp(a.name,b.name));   // lowest closing rank (most competitive) at the top
  // both ladders share the same scale (taken from all specialities), size and plotting code
  const xmax=lNiceMax(Math.max(...pts.map(p=>p.max))*1.02);
  lDraw(box,$('l-tip'),card,pts,xmax,qn,cn,'l-plot');
  fav.hidden=false;
  const fp=pts.filter(p=>L.fav.has(p.key));
  $('l-fc').textContent=fp.length+' selected'+(L.fav.size>fp.length?' · '+(L.fav.size-fp.length)+' without data for these filters':'');
  $('l-fclear').hidden=!L.fav.size;
  if(!fp.length)$('l-fbox').innerHTML='';
  else lDraw($('l-fbox'),$('l-ftip'),$('l-fcard'),fp,xmax,qn,cn,'l-fplot');
}
function lToggle(key){L.fav.has(key)?L.fav.delete(key):L.fav.add(key);LS.set('seatwise_ladder_fav',L.fav);renderLadder();}
function lDraw(box,tip,card,pts,xmax,qn,cn,svgId){
  box.innerHTML='<svg id="'+svgId+'" role="img" aria-label="Closing rank of the specialities"></svg>';
  const sv=$(svgId);
  const W=Math.max(300,box.clientWidth||900),narrow=W<560;
  const rowH=narrow?30:27,mt=34,mb=44,ml=narrow?Math.round(W*.42):Math.min(340,Math.round(W*.3)),mr=narrow?52:70;
  const H=mt+mb+pts.length*rowH;
  sv.setAttribute('viewBox',`0 0 ${W} ${H}`);sv.setAttribute('width',W);sv.setAttribute('height',H);sv.style.height=H+'px';
  const step=lNiceStep(xmax,narrow?4:8);
  const x=v=>ml+(v/xmax)*(W-ml-mr);
  pts.forEach((p,k)=>{
    const sel=svgId==='l-plot'&&L.fav.has(p.key);
    if(sel)lEl('rect',{x:0,y:mt+k*rowH,width:W,height:rowH,fill:'#8b7cff','fill-opacity':.14},sv);
    else if(k%2===0)lEl('rect',{x:0,y:mt+k*rowH,width:W,height:rowH,fill:'#fff','fill-opacity':.025},sv);
  });
  for(let v=0;v<=xmax+1e-9;v+=step){
    lEl('line',{x1:x(v),x2:x(v),y1:mt-4,y2:H-mb+4,stroke:'#262626'},sv);
    for(const ty of [mt-12,H-mb+22]){const t=lEl('text',{x:x(v),y:ty,'text-anchor':'middle',fill:'#8a8a8a','font-size':11},sv);t.textContent=lK(Math.round(v));}
  }
  const at=lEl('text',{x:ml+(W-ml-mr)/2,y:H-8,'text-anchor':'middle',fill:'#a3a3a3','font-size':11.5,'font-weight':700,'letter-spacing':'.08em'},sv);
  at.textContent=narrow?'CLOSING RANK':'CLOSING RANK  (lower = more competitive)';
  lEl('line',{x1:ml,x2:W-mr,y1:H-mb+4,y2:H-mb+4,stroke:'#555'},sv);
  const maxChars=Math.floor((ml-34)/(narrow?6.4:6.9));
  pts.forEach((p,k)=>{
    const cy=mt+k*rowH+rowH/2,cx=x(p.max),dip=p.t==='D',fav=L.fav.has(p.key);
    const row=lEl('g',{tabindex:0,role:'img','aria-label':`${p.name}: closing rank ${fmt(p.max)}${fav?', favourite':''}`},sv);row.style.outline='none';
    const hl=lEl('rect',{x:0,y:cy-rowH/2,width:W,height:rowH,fill:'#fff','fill-opacity':0},row);
    lEl('line',{x1:ml,x2:cx,y1:cy,y2:cy,stroke:'#3a3a3a','stroke-width':1.2,'stroke-dasharray':'2 3'},row);
    const star=lEl('text',{x:8,y:cy+4.5,fill:fav?'#8b7cff':'#555','font-size':14},row);star.textContent=fav?'★':'☆';
    const lbl=lEl('text',{x:ml-10,y:cy+4,'text-anchor':'end',fill:fav?'#fff':'#d6d6d6','font-size':narrow?10.5:11.5,'font-weight':fav?800:600},row);
    const nm=Math.max(4,maxChars);
    lbl.textContent=p.name.length>nm?p.name.slice(0,nm-1)+'…':p.name;
    const glow=lEl('circle',{cx,cy,r:11,fill:'#8b7cff','fill-opacity':0},row);
    const dot=lEl('circle',{cx,cy,r:6,fill:dip?'#f5f5f7':'#8b7cff',stroke:dip?'#8b7cff':'#fff','stroke-width':dip?2.4:1.6},row);
    const val=lEl('text',{x:cx+13,y:cy+4,fill:'#f5f5f7','font-size':11.5,'font-weight':800},row);val.textContent=fmt(p.max);
    if(cx+13+val.getComputedTextLength()>W-4){val.setAttribute('x',cx-13);val.setAttribute('text-anchor','end');}
    const on=()=>{hl.setAttribute('fill-opacity',.06);glow.setAttribute('fill-opacity',.3);dot.setAttribute('r',8);
      tip.innerHTML=`<div class="n">${esc(p.name)}</div><div class="r">${fmt(p.max)}</div><div class="m">${dip?'Diploma':'MD / MS / DNB'} · ${fmt(p.cnt)} allotment${p.cnt===1?'':'s'}<br>Quota: ${esc(qn.join(', '))}<br>Category: ${esc(cn.join(', '))}<br>${fav?'★ In favourites · click to remove':'☆ Click to add to favourites'}</div>`;
      const cr=card.getBoundingClientRect(),br=box.getBoundingClientRect();
      const tw=Math.min(300,cr.width-16);tip.style.maxWidth=tw+'px';
      let left=br.left-cr.left+cx+18;if(left+tw>cr.width-8)left=br.left-cr.left+cx-tw-18;if(left<8)left=8;
      tip.style.left=left+'px';
      const th=tip.offsetHeight||110;let top=br.top-cr.top+cy-th/2;top=Math.max(40,Math.min(top,cr.height-th-8));tip.style.top=top+'px';
      tip.classList.add('on');};
    const off=()=>{hl.setAttribute('fill-opacity',0);glow.setAttribute('fill-opacity',0);dot.setAttribute('r',6);tip.classList.remove('on');};
    row.addEventListener('mouseenter',on);row.addEventListener('mouseleave',off);
    row.addEventListener('focus',on);row.addEventListener('blur',off);row.addEventListener('touchstart',on,{passive:true});
    row.addEventListener('click',()=>lToggle(p.key));
    row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();lToggle(p.key);}});
  });
}
$('l-fclear').onclick=()=>{L.fav.clear();LS.set('seatwise_ladder_fav',L.fav);renderLadder();};
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-la]');if(!b||!DS)return;
  const [w,m]=b.dataset.la.split('-'),on=m==='all',ds=DS;
  const setAll=(set,arr)=>{on?arr.forEach(x=>set.add(x)):arr.forEach(x=>set.delete(x));};
  if(w==='q')setAll(L.q,ds.quotas);else setAll(L.c,ds.cats);
  buildLadder();
});
let lrz;window.addEventListener('resize',()=>{clearTimeout(lrz);lrz=setTimeout(renderLadder,120);});

/* ================= UNDER 10,000 RANK VIEW (Round 1 / 1.csv only) =================
   Counts allotments with Rank < 10,000 per branch (same branch grouping as the Cutoff page). Uses only the Round 1 dataset,
   never the Stray round. Each row is one candidate's allotment; an exact repeat of the same Rank within the same Quota is ignored. */
const U_LIMIT=30000;
const U={type:'ALL',sort:'rank',band:U_LIMIT,term:''};
const U_BANDS=[[10000,'Under 10K'],[20000,'Under 20K'],[30000,'Under 30K']];
function uBuildChips(){
  const bb=$('u-band');bb.innerHTML='';
  U_BANDS.forEach(([v,l])=>{const b=document.createElement('button');b.type='button';b.textContent=l;b.dataset.v=v;b.setAttribute('aria-pressed',U.band===v);bb.appendChild(b);});
}
function uRender(){
  const ds=DS;if(!ds||!premium||$('v-u10k').hidden)return;
  const out=$('u-out');
  const got=need(`/analysis/branches?band=${U.band}&type=${U.type}`,()=>{if(view==='u10k')uRender();});
  if(!got)return;
  const cnt=new Map(got.counts);let total=0;
  for(const n of cnt.values())total+=n;
  if(!total){out.innerHTML='<div class="nodata">No Data Available</div>';return;}
  const pct=n=>(n/total*100).toFixed(2)+'%';
  const term=U.term.trim().toLowerCase();
  let html=`<div class="u-kpis"><div class="u-kpi"><b>Total candidates</b><span>${fmt(total)}</span><small>Rank below ${fmt(U.band)} · Round 1</small></div></div>`;
  // Branch rank is by number of candidates, highest = 1 (equal counts share a rank).
  const all=[...cnt].map(([m,n])=>({m,n,name:ds.mcourses[m].n,t:ds.mcourses[m].t}));
  for(const title of ['All Branches']){
    const grp=all.slice().sort((a,b)=>b.n-a.n||cmp(a.name,b.name));
    let prev=-1,pr=0;grp.forEach((x,i)=>{if(x.n!==prev){pr=i+1;prev=x.n;}x.rank=pr;});
    const gtot=grp.reduce((s,x)=>s+x.n,0);
    html+=`<div class="group"><div class="ghead"><h3>${title}</h3><span class="cnt">${fmt(gtot)} candidates · ${pct(gtot)}</span></div>`;
    let rows=grp.filter(x=>!term||x.name.toLowerCase().includes(term));
    if(U.sort==='rank')rows.sort((a,b)=>a.rank-b.rank||cmp(a.name,b.name));
    else if(U.sort==='fewest')rows.sort((a,b)=>a.n-b.n||cmp(a.name,b.name));
    else if(U.sort==='az')rows.sort((a,b)=>cmp(a.name,b.name)||(a.t<b.t?-1:1));
    else rows.sort((a,b)=>cmp(b.name,a.name)||(a.t<b.t?-1:1));
    if(!rows.length){html+='<div class="nodata">'+(grp.length?'No branch matches':'No Data Available')+'</div></div>';continue;}
    const maxn=grp[0].n,shown=rows.reduce((s,x)=>s+x.n,0);
    html+=`<div class="u-tablewrap"><table class="u-table"><thead><tr><th>Branch rank</th><th>Branch</th><th class="num">Candidates</th><th class="num">% of total</th><th class="barcol">Share</th></tr></thead><tbody>`;
    for(const x of rows){
      const type=x.t==='M'?'MD / MS / DNB':'DIPLOMA';
      html+=`<tr><td><span class="u-rk${x.rank===1?' top':''}">${x.rank}</span></td><td><span class="u-bname">${esc(x.name)}</span> <span class="tag${x.t==='D'?' r':''}">${type}</span></td><td class="num">${fmt(x.n)}</td><td class="num">${pct(x.n)}</td><td class="barcol"><div class="u-bar"><i style="width:${(x.n/maxn*100).toFixed(1)}%"></i></div></td></tr>`;
    }
    html+=`</tbody><tfoot><tr><td></td><td>${rows.length===grp.length?'Total':'Shown ('+rows.length+' of '+grp.length+' branches)'}</td><td class="num">${fmt(shown)}</td><td class="num">${pct(shown)}</td><td class="barcol"></td></tr></tfoot></table></div></div>`;
  }
  out.innerHTML=html;
}
function showU10k(){uBuildChips();uRender();}
$('u-band').onclick=e=>{const b=e.target.closest('button');if(!b)return;U.band=Number(b.dataset.v);
  [...$('u-band').children].forEach(x=>x.setAttribute('aria-pressed',x===b));uRender();};
$('u-type').onclick=e=>{const b=e.target.closest('button');if(!b)return;U.type=b.dataset.v;
  [...$('u-type').children].forEach(x=>x.setAttribute('aria-pressed',x===b));uRender();};
$('u-sort').onclick=e=>{const b=e.target.closest('button');if(!b)return;U.sort=b.dataset.v;
  [...$('u-sort').children].forEach(x=>x.setAttribute('aria-pressed',x===b));uRender();};
$('u-search').oninput=e=>{U.term=e.target.value;uRender();};
/* ================= DEMAND VIEW (Round 1 / 1.csv) =================
   Demand = Number of Seats / Cutoff Rank, per speciality (same merged speciality grouping, Quota x Category filters and
   closing-rank calculation as the Ladder). Number of Seats = allotment records matching the selected Quota x Category;
   Cutoff Rank = the closing (highest) rank among those records. Higher value = higher demand. */
const D={q:new Set(),c:new Set(),init:false,fav:new Set(LS.get('seatwise_demand_fav'))};
const dFmt=v=>v>=100?fmt(Math.round(v)):v>=1?v.toFixed(2):v.toPrecision(3);
function dDec(step){let d=0;while(d<10&&Math.abs(step*Math.pow(10,d)-Math.round(step*Math.pow(10,d)))>1e-9)d++;return d;}
function showDemand(){buildDemand();}
function buildDemand(){
  const ds=DS;if(!ds||!premium)return;
  const SQ=sortNames(ds.quotas),SC=sortNames(ds.cats);
  if(!D.init){
    D.q.add(ds.quotas.includes('All India')?'All India':SQ[0]);D.c.add(ds.cats.includes('Open')?'Open':SC[0]);
    D.init=true;
  }
  gchips($('d-q'),SQ,i=>D.q.has(SQ[i]),i=>{D.q.has(SQ[i])?D.q.delete(SQ[i]):D.q.add(SQ[i]);renderDemand();},quotaMain(SQ),'Other Quotas',false);
  gchips($('d-c'),SC,i=>D.c.has(SC[i]),i=>{D.c.has(SC[i])?D.c.delete(SC[i]):D.c.add(SC[i]);renderDemand();},catMain(SC),'PwD',false);
  renderDemand();
}
function renderDemand(){
  if(!DS||!premium||$('v-demand').hidden)return;
  const ds=DS;
  $('d-qc').textContent=D.q.size+' selected';$('d-cc').textContent=D.c.size+' selected';
  const card=$('d-card'),box=$('d-box'),fav=$('d-fav');$('d-tip').classList.remove('on');$('d-ftip').classList.remove('on');
  const qs=sel(D.q,ds.quotas),cs=sel(D.c,ds.cats);
  if(!qs||!cs){card.hidden=true;fav.hidden=true;box.innerHTML='';return;}
  const got=need(`/analysis/demand?q=${qs}&c=${cs}`,()=>{if(view==='demand')renderDemand();});
  if(!got)return;
  card.hidden=false;
  const qn=[...D.q].filter(x=>ds.quotas.includes(x)).sort(cmp),cn=[...D.c].filter(x=>ds.cats.includes(x)).sort(cmp);
  const pts=got.points.map(r=>{const c=ds.mcourses[r.i];return {key:ckey(c),name:c.t==='D'?c.n+' · Diploma':c.n,t:c.t,max:r.max,cnt:r.cnt,dem:r.cnt/r.max*100};});
  if(!pts.length){box.innerHTML='<div class="nodata">No Data Available</div>';fav.hidden=true;return;}
  pts.sort((a,b)=>b.dem-a.dem||cmp(a.name,b.name));   // highest demand at the top
  const xmax=lNiceMax(Math.max(...pts.map(p=>p.dem))*1.02);
  dDraw(box,$('d-tip'),card,pts,xmax,qn,cn,'d-plot');
  fav.hidden=false;
  const fp=pts.filter(p=>D.fav.has(p.key));
  $('d-fc').textContent=fp.length+' selected'+(D.fav.size>fp.length?' · '+(D.fav.size-fp.length)+' without data for these filters':'');
  $('d-fclear').hidden=!D.fav.size;
  if(!fp.length)$('d-fbox').innerHTML='';
  else dDraw($('d-fbox'),$('d-ftip'),$('d-fcard'),fp,xmax,qn,cn,'d-fplot');
}
function dToggle(key){D.fav.has(key)?D.fav.delete(key):D.fav.add(key);LS.set('seatwise_demand_fav',D.fav);renderDemand();}
function dDraw(box,tip,card,pts,xmax,qn,cn,svgId){
  box.innerHTML='<svg id="'+svgId+'" role="img" aria-label="Demand of the specialities"></svg>';
  const sv=$(svgId);
  const W=Math.max(300,box.clientWidth||900),narrow=W<560;
  const rowH=narrow?30:27,mt=34,mb=44,ml=narrow?Math.round(W*.42):Math.min(340,Math.round(W*.3)),mr=narrow?60:78;
  const H=mt+mb+pts.length*rowH;
  sv.setAttribute('viewBox',`0 0 ${W} ${H}`);sv.setAttribute('width',W);sv.setAttribute('height',H);sv.style.height=H+'px';
  const step=lNiceStep(xmax,narrow?4:8),dec=dDec(step);
  const x=v=>ml+(v/xmax)*(W-ml-mr);
  pts.forEach((p,k)=>{
    const sel=svgId==='d-plot'&&D.fav.has(p.key);
    if(sel)lEl('rect',{x:0,y:mt+k*rowH,width:W,height:rowH,fill:'#8b7cff','fill-opacity':.14},sv);
    else if(k%2===0)lEl('rect',{x:0,y:mt+k*rowH,width:W,height:rowH,fill:'#fff','fill-opacity':.025},sv);
  });
  for(let n=0;n*step<=xmax+1e-9;n++){
    const v=n*step;
    lEl('line',{x1:x(v),x2:x(v),y1:mt-4,y2:H-mb+4,stroke:'#262626'},sv);
    for(const ty of [mt-12,H-mb+22]){const t=lEl('text',{x:x(v),y:ty,'text-anchor':'middle',fill:'#8a8a8a','font-size':11},sv);t.textContent=v.toFixed(dec);}
  }
  const at=lEl('text',{x:ml+(W-ml-mr)/2,y:H-8,'text-anchor':'middle',fill:'#a3a3a3','font-size':11.5,'font-weight':700,'letter-spacing':'.08em'},sv);
  at.textContent=narrow?'DEMAND':'DEMAND  (higher = more in demand)';
  lEl('line',{x1:ml,x2:W-mr,y1:H-mb+4,y2:H-mb+4,stroke:'#555'},sv);
  const maxChars=Math.floor((ml-34)/(narrow?6.4:6.9));
  pts.forEach((p,k)=>{
    const cy=mt+k*rowH+rowH/2,cx=x(p.dem),dip=p.t==='D',fav=D.fav.has(p.key);
    const row=lEl('g',{tabindex:0,role:'img','aria-label':`${p.name}: demand ${dFmt(p.dem)}, ${fmt(p.cnt)} seats, cutoff rank ${fmt(p.max)}${fav?', in custom list':''}`},sv);row.style.outline='none';
    const hl=lEl('rect',{x:0,y:cy-rowH/2,width:W,height:rowH,fill:'#fff','fill-opacity':0},row);
    lEl('line',{x1:ml,x2:cx,y1:cy,y2:cy,stroke:'#3a3a3a','stroke-width':1.2,'stroke-dasharray':'2 3'},row);
    const star=lEl('text',{x:8,y:cy+4.5,fill:fav?'#8b7cff':'#555','font-size':14},row);star.textContent=fav?'★':'☆';
    const lbl=lEl('text',{x:ml-10,y:cy+4,'text-anchor':'end',fill:fav?'#fff':'#d6d6d6','font-size':narrow?10.5:11.5,'font-weight':fav?800:600},row);
    const nm=Math.max(4,maxChars);
    lbl.textContent=p.name.length>nm?p.name.slice(0,nm-1)+'…':p.name;
    const glow=lEl('circle',{cx,cy,r:11,fill:'#8b7cff','fill-opacity':0},row);
    const dot=lEl('circle',{cx,cy,r:6,fill:dip?'#f5f5f7':'#8b7cff',stroke:dip?'#8b7cff':'#fff','stroke-width':dip?2.4:1.6},row);
    const val=lEl('text',{x:cx+13,y:cy+4,fill:'#f5f5f7','font-size':11.5,'font-weight':800},row);val.textContent=dFmt(p.dem);
    if(cx+13+val.getComputedTextLength()>W-4){val.setAttribute('x',cx-13);val.setAttribute('text-anchor','end');}
    const on=()=>{hl.setAttribute('fill-opacity',.06);glow.setAttribute('fill-opacity',.3);dot.setAttribute('r',8);
      tip.innerHTML=`<div class="n">${esc(p.name)}</div><div class="r">${dFmt(p.dem)}</div><div class="m">${dip?'Diploma':'MD / MS / DNB'}<br>Seats: ${fmt(p.cnt)} · Cutoff rank: ${fmt(p.max)}<br>Quota: ${esc(qn.join(', '))}<br>Category: ${esc(cn.join(', '))}<br>${fav?'★ In custom list · click to remove':'☆ Click to add to custom list'}</div>`;
      const cr=card.getBoundingClientRect(),br=box.getBoundingClientRect();
      const tw=Math.min(300,cr.width-16);tip.style.maxWidth=tw+'px';
      let left=br.left-cr.left+cx+18;if(left+tw>cr.width-8)left=br.left-cr.left+cx-tw-18;if(left<8)left=8;
      tip.style.left=left+'px';
      const th=tip.offsetHeight||110;let top=br.top-cr.top+cy-th/2;top=Math.max(40,Math.min(top,cr.height-th-8));tip.style.top=top+'px';
      tip.classList.add('on');};
    const off=()=>{hl.setAttribute('fill-opacity',0);glow.setAttribute('fill-opacity',0);dot.setAttribute('r',6);tip.classList.remove('on');};
    row.addEventListener('mouseenter',on);row.addEventListener('mouseleave',off);
    row.addEventListener('focus',on);row.addEventListener('blur',off);row.addEventListener('touchstart',on,{passive:true});
    row.addEventListener('click',()=>dToggle(p.key));
    row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();dToggle(p.key);}});
  });
}
$('d-fclear').onclick=()=>{D.fav.clear();LS.set('seatwise_demand_fav',D.fav);renderDemand();};
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-da]');if(!b||!DS)return;
  const [w,m]=b.dataset.da.split('-'),on=m==='all',ds=DS;
  const setAll=(set,arr)=>{on?arr.forEach(x=>set.add(x)):arr.forEach(x=>set.delete(x));};
  if(w==='q')setAll(D.q,ds.quotas);else setAll(D.c,ds.cats);
  buildDemand();
});
let drz;window.addEventListener('resize',()=>{clearTimeout(drz);drz=setTimeout(renderDemand,120);});

/* ================= loading the filter names ================= */
function say(kind,main){const m=$('x-msg');m.hidden=false;m.className='xmsg '+kind;m.textContent=main;}
let loading=false;
async function loadMeta(){
  if(loading)return;
  loading=true;
  say('','Loading Round 1 data…');
  let ds;
  try{ds=await getJSON('/ranks/meta');}catch(err){say('err','Round 1 could not be loaded — '+err.message);loading=false;return;}
  DS=ds;loading=false;
  $('x-msg').hidden=true;
  T.q.add(ds.quotas.includes('All India')?'All India':sortNames(ds.quotas)[0]);T.c.add(ds.cats.includes('Open')?'Open':sortNames(ds.cats)[0]);
  buildCutoff();buildLadder();
  if(!$('tools').hidden)show(view);
}
markLocks();
toolRoute();

})();
