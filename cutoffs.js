/* Cutoff, Cutoffs Ladder, Demand and Branch Analysis pages. Self-contained: does not touch the Home, Premium or payment code. */
(()=>{
"use strict";
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-IN');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ================= CSV PARSING (RFC 4180, local) ================= */
function parseCSV(text){
  if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);
  const nl=text.search(/\r|\n/), first=nl<0?text:text.slice(0,nl);
  const cnt=ch=>{let n=0,q=false;for(const c of first){if(c==='"')q=!q;else if(!q&&c===ch)n++;}return n;};
  let delim=',';const cands=[',','\t',';'];let best=-1;
  for(const d of cands){const n=cnt(d);if(n>best){best=n;delim=d;}}
  const rows=[];let row=[],f='',inQ=false,i=0;const L=text.length;
  while(i<L){
    const c=text[i];
    if(inQ){
      if(c==='"'){if(text[i+1]==='"'){f+='"';i+=2;continue;}inQ=false;i++;continue;}
      f+=c;i++;continue;
    }
    if(c==='"'&&f===''){inQ=true;i++;continue;}
    if(c===delim){row.push(f);f='';i++;continue;}
    if(c==='\r'||c==='\n'){
      row.push(f);f='';
      if(row.length>1||row[0].trim()!=='')rows.push(row);
      row=[];if(c==='\r'&&text[i+1]==='\n')i++;i++;continue;
    }
    f+=c;i++;
  }
  if(f!==''||row.length){row.push(f);if(row.length>1||row[0].trim()!=='')rows.push(row);}
  return rows;
}

/* ================= COURSE CLASSIFICATION =================
   RAWMAP lists every distinct course name found in the supplied CSV and the qualification group
   (M = MD / MS / DNB, D = Diploma) and speciality it belongs to. It is used for grouping only;
   the original course text of every record is kept untouched. */
const RAWMAP={"(NBEMS) ANAESTHESIOLOGY":["M","ANAESTHESIOLOGY"],"(NBEMS) ANATOMY":["M","ANATOMY"],"(NBEMS) BIOCHEMISTRY":["M","BIOCHEMISTRY"],"(NBEMS) CARDIO VASCULAR AND THORACIC SURGERY (DIRECT 6 YEARS COURSE)":["M","CARDIO VASCULAR & THORACIC SURGERY (DIRECT 6 YR)"],"(NBEMS) COMMUNITY MEDICINE":["M","COMMUNITY MEDICINE"],"(NBEMS) DERMATOLOGY, VENEREOLOGY AND LEPROSY":["M","DERMATOLOGY"],"(NBEMS) EMERGENCY MEDICINE":["M","EMERGENCY MEDICINE"],"(NBEMS) FAMILY MEDICINE":["M","FAMILY MEDICINE"],"(NBEMS) FORENSIC MEDICINE":["M","FORENSIC MEDICINE"],"(NBEMS) GENERAL MEDICINE":["M","GENERAL MEDICINE"],"(NBEMS) GENERAL SURGERY":["M","GENERAL SURGERY"],"(NBEMS) GERIATRIC MEDICINE":["M","GERIATRIC MEDICINE"],"(NBEMS) HOSPITAL ADMINISTRATION":["M","HOSPITAL ADMINISTRATION"],"(NBEMS) IMMUNOHEMATOLOGY AND BLOOD TRANSFUSION":["M","IMMUNOHAEMATOLOGY & BLOOD TRANSFUSION"],"(NBEMS) MICROBIOLOGY":["M","MICROBIOLOGY"],"(NBEMS) NEURO SURGERY (DIRECT 6 YEARS COURSE)":["M","NEURO SURGERY (DIRECT 6 YR)"],"(NBEMS) NUCLEAR MEDICINE":["M","NUCLEAR MEDICINE"],"(NBEMS) OBSTETRICS AND GYNAECOLOGY":["M","OBSTETRICS & GYNAECOLOGY"],"(NBEMS) OPHTHALMOLOGY":["M","OPHTHALMOLOGY"],"(NBEMS) ORTHOPAEDICS":["M","ORTHOPAEDICS"],"(NBEMS) OTORHINOLARYNGOLO GY (ENT)":["M","ENT (OTORHINOLARYNGOLOGY)"],"(NBEMS) PAEDIATRIC SURGERY (DIRECT 6 YEARS COURSE)":["M","PAEDIATRIC SURGERY (DIRECT 6 YR)"],"(NBEMS) PAEDIATRICS":["M","PAEDIATRICS"],"(NBEMS) PALLIATIVE MEDICINE":["M","PALLIATIVE MEDICINE"],"(NBEMS) PATHOLOGY":["M","PATHOLOGY"],"(NBEMS) PHARMACOLOGY":["M","PHARMACOLOGY"],"(NBEMS) PHYSICAL MEDICINE AND REHABILITATION":["M","PHYSICAL MEDICINE & REHABILITATION"],"(NBEMS) PHYSIOLOGY":["M","PHYSIOLOGY"],"(NBEMS) PLASTIC AND RECONSTRUCTIVE SURGERY (DIRECT 6 YEARS COURSE)":["M","PLASTIC & RECONSTRUCTIVE SURGERY (DIRECT 6 YR)"],"(NBEMS) PSYCHIATRY":["M","PSYCHIATRY"],"(NBEMS) RADIATION ONCOLOGY":["M","RADIATION ONCOLOGY"],"(NBEMS) RADIO DIAGNOSIS":["M","RADIO DIAGNOSIS"],"(NBEMS) RESPIRATORY MEDICINE":["M","RESPIRATORY MEDICINE"],"(NBEMS-DIPLOMA) ANAESTHESIOLOGY":["D","ANAESTHESIOLOGY"],"(NBEMS-DIPLOMA) EMERGENCY MEDICINE":["D","EMERGENCY MEDICINE"],"(NBEMS-DIPLOMA) ENT":["D","ENT (OTORHINOLARYNGOLOGY)"],"(NBEMS-DIPLOMA) FAMILY MEDICINE":["D","FAMILY MEDICINE"],"(NBEMS-DIPLOMA) OBSTETRICS AND GYNAECOLOGY":["D","OBSTETRICS & GYNAECOLOGY"],"(NBEMS-DIPLOMA) OPHTHALMOLOGY":["D","OPHTHALMOLOGY"],"(NBEMS-DIPLOMA) PAEDIATRICS":["D","PAEDIATRICS"],"(NBEMS-DIPLOMA) RADIO DIAGNOSIS":["D","RADIO DIAGNOSIS"],"(NBEMS-DIPLOMA) TUBERCULOSIS AND CHEST DISEASE":["D","TB & CHEST DISEASES"],"Dermatology, Venereology and Leprosy (D.D.V.L.)":["D","DERMATOLOGY"],"Diploma in Anaesthesiology (D.A.)":["D","ANAESTHESIOLOGY"],"Diploma in Clinical Pathology (D.C.P.)":["D","CLINICAL PATHOLOGY"],"Diploma in Diabetology":["D","DIABETOLOGY"],"Diploma in Forensic Medicine (D.F.M.)":["D","FORENSIC MEDICINE"],"Diploma in Health Administration (D.H.A.)":["D","HEALTH ADMINISTRATION"],"Diploma in Immuno- Haematology and Blood Transfusion (D.I.H.B.T.)":["D","IMMUNOHAEMATOLOGY & BLOOD TRANSFUSION"],"Diploma in Obstetrics and Gynaecology (D.G.O.)":["D","OBSTETRICS & GYNAECOLOGY"],"Diploma in Ophthalmology (D.O.)":["D","OPHTHALMOLOGY"],"Diploma in Orthopaedics (D.Orth.)":["D","ORTHOPAEDICS"],"Diploma in Otorhinolaryngology (D.L.O.)":["D","ENT (OTORHINOLARYNGOLOGY)"],"Diploma in Paediatrics (D.C.H.)":["D","PAEDIATRICS"],"Diploma in Psychiatry (D.P.M.)":["D","PSYCHIATRY"],"Diploma in Public Health (D.P.H.)":["D","PUBLIC HEALTH"],"Diploma in Radiation Medicine (D.R.M.)":["D","RADIATION MEDICINE"],"Diploma in Radiodiagnosis (D.M.R.D.)":["D","RADIO DIAGNOSIS"],"Diploma in Sport Medicine (D.S.M.)":["D","SPORTS MEDICINE"],"Diploma in Tuberculosis and Chest Diseases (D.T.C.D.)":["D","TB & CHEST DISEASES"],"M.Ch. (Neuro Surgery)":["M","NEURO SURGERY (M.Ch.)"],"M.D. Anaesthesiology":["M","ANAESTHESIOLOGY"],"M.D. Anatomy":["M","ANATOMY"],"M.D. Bio-Chemistry":["M","BIOCHEMISTRY"],"M.D. Community Medicine/Social and Preventive Medicine":["M","COMMUNITY MEDICINE"],"M.D. Dermatology, Venereology and Leprosy/Dermatology":["M","DERMATOLOGY"],"M.D. Emergency Medicine":["M","EMERGENCY MEDICINE"],"M.D. Family Medicine":["M","FAMILY MEDICINE"],"M.D. Forensic Medicine and Toxicology/Forensic Medicine":["M","FORENSIC MEDICINE"],"M.D. General Medicine":["M","GENERAL MEDICINE"],"M.D. Geriatrics":["M","GERIATRIC MEDICINE"],"M.D. Hospital Administration":["M","HOSPITAL ADMINISTRATION"],"M.D. Immuno Haematology and Blood Transfusion":["M","IMMUNOHAEMATOLOGY & BLOOD TRANSFUSION"],"M.D. Laboratory Medicine":["M","LABORATORY MEDICINE"],"M.D. Master of Public Health - Epidemiology":["M","MPH EPIDEMIOLOGY"],"M.D. Microbiology":["M","MICROBIOLOGY"],"M.D. Nuclear Medicine":["M","NUCLEAR MEDICINE"],"M.D. Paediatrics":["M","PAEDIATRICS"],"M.D. Palliative Medicine":["M","PALLIATIVE MEDICINE"],"M.D. Pathology":["M","PATHOLOGY"],"M.D. Pharmacology":["M","PHARMACOLOGY"],"M.D. Physical Medicine and Rehabilitation":["M","PHYSICAL MEDICINE & REHABILITATION"],"M.D. Physiology":["M","PHYSIOLOGY"],"M.D. Psychiatry":["M","PSYCHIATRY"],"M.D. Radiation Oncology/ Radiotherapy":["M","RADIATION ONCOLOGY"],"M.D. Radio-Diagnosis /Radiology":["M","RADIO DIAGNOSIS"],"M.D. Respiratory Medicine/Tuberculosis and Respiratory Diseases":["M","RESPIRATORY MEDICINE"],"M.D. Sports Medicine":["M","SPORTS MEDICINE"],"M.D. Tropical Medicine":["M","TROPICAL MEDICINE"],"M.D.(COMMUNITY HEALTH ADMN.)":["M","COMMUNITY HEALTH ADMINISTRATION"],"M.S. General Surgery":["M","GENERAL SURGERY"],"M.S. Obstetrics and Gynaecology":["M","OBSTETRICS & GYNAECOLOGY"],"M.S. Ophthalmology":["M","OPHTHALMOLOGY"],"M.S. Orthopaedics":["M","ORTHOPAEDICS"],"M.S. Otorhinolaryngology/ENT":["M","ENT (OTORHINOLARYNGOLOGY)"],"M.S. Traumatology and Surgery":["M","TRAUMATOLOGY & SURGERY"]};
const KEY=s=>s.toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
// Fallback for a course name that is not in RAWMAP (e.g. appears only in a future round): a whole-word DIPLOMA
// in the name makes it a Diploma course; everything else is MD/MS/DNB. It is never merged into another speciality.
/* Stray 2025 (2.csv) prints course names wrapped over several lines / in other spellings. These lookups only decide which speciality
   group a course belongs to (the course text itself is never altered). Exact RAWMAP matches (Round 1) are always tried first. */
const CANON=s=>s.replace(/[\s\u0002]+/g,' ').trim().toLowerCase();
const RAWCANON=new Map(Object.entries(RAWMAP).map(([k,v])=>[CANON(k),v]));
const EXTRAMAP={"m.d. (derm.,vene. and leprosy)/ (dermatology)/(skin and venereal diseases)/(venereol ogy)":["M","DERMATOLOGY"],"m.d. (radio diagnosis)":["M","RADIO DIAGNOSIS"],"m.d. (general medicine)":["M","GENERAL MEDICINE"],"m.s. (general surgery)":["M","GENERAL SURGERY"],"m.d. (paediatrics)":["M","PAEDIATRICS"],"(nbems) dermatology and venereology and leprosy":["M","DERMATOLOGY"],"m.d. (obst. and gynae)/ms (obstetrics and gynaecology)":["M","OBSTETRICS & GYNAECOLOGY"],"m.d. (radiotherapy/ radiation oncology)":["M","RADIATION ONCOLOGY"],"m.d. (aerospace medicine)":["M","AEROSPACE MEDICINE"],"(nbems-diploma)radio-diagnosis":["D","RADIO DIAGNOSIS"],"m.s. (orthopaedics)":["M","ORTHOPAEDICS"],"m.s. (e.n.t.)":["M","ENT (OTORHINOLARYNGOLOGY)"],"m.d. (tuberculosis and respiratory diseases)/pulmonary medicine /m.d. (respiratory medicine)":["M","RESPIRATORY MEDICINE"],"m.d. (psychiatry)":["M","PSYCHIATRY"],"m.d. (anaesthesiology)":["M","ANAESTHESIOLOGY"],"m.d. (emergency and critical care)/m.d. (emergency medicine)":["M","EMERGENCY MEDICINE"],"m.s. (ophthalmology)":["M","OPHTHALMOLOGY"],"(nbems-diploma) radio-diagnosis":["D","RADIO DIAGNOSIS"],"m.d. (pathology)":["M","PATHOLOGY"],"diploma in orthopaedics":["D","ORTHOPAEDICS"],"(nbems) otorhinolaryngology (e.n.t.)":["M","ENT (OTORHINOLARYNGOLOGY)"],"diploma in child health/ paediatrics":["D","PAEDIATRICS"],"m.d. (family medicine)":["M","FAMILY MEDICINE"],"(nbems-diploma) tuberculosis and chest diseases":["D","TB & CHEST DISEASES"],"m.d. (physical med. and rehabilitation)":["M","PHYSICAL MEDICINE & REHABILITATION"],"m.d. (pharmacology)":["M","PHARMACOLOGY"],"m.d. (microbiology)":["M","MICROBIOLOGY"],"(nbems-diploma) otorhinolaryngology (e.n.t.)":["D","ENT (OTORHINOLARYNGOLOGY)"],"dip.in medical radio diagnosis":["D","RADIO DIAGNOSIS"],"dip. in sports medicine":["D","SPORTS MEDICINE"],"m.d. (hospital administration)":["M","HOSPITAL ADMINISTRATION"],"diploma in oto rhino-laryngology":["D","ENT (OTORHINOLARYNGOLOGY)"],"m.d. (preventive and social medicine)/ community medicine":["M","COMMUNITY MEDICINE"],"diploma-emergency medicine":["D","EMERGENCY MEDICINE"],"diploma in ophthalmology/dom s":["D","OPHTHALMOLOGY"],"m.d. in transfusion medicine/ immuno haematology and blood transfusion":["M","IMMUNOHAEMATOLOGY & BLOOD TRANSFUSION"],"m.d. (biochemistry)":["M","BIOCHEMISTRY"],"m.d. (forensic medicine)":["M","FORENSIC MEDICINE"],"md/ms (anatomy)":["M","ANATOMY"],"dip. in phy. medicine and rehab.":["D","PHYSICAL MEDICINE & REHABILITATION"],"diploma in anaesthesiology":["D","ANAESTHESIOLOGY"],"(nbems) immuno haematology and blood transfusion":["M","IMMUNOHAEMATOLOGY & BLOOD TRANSFUSION"],"m.d. (physiology)":["M","PHYSIOLOGY"],"diploma in health administration":["D","HEALTH ADMINISTRATION"],"dip.in gynae. and obst.":["D","OBSTETRICS & GYNAECOLOGY"],"diploma in clinical pathology":["D","CLINICAL PATHOLOGY"],"m.d. (palliative medicine)":["M","PALLIATIVE MEDICINE"],"m.d. (community health and admn.)":["M","COMMUNITY HEALTH ADMINISTRATION"],"m.p.h. (epidemiology)":["M","MPH EPIDEMIOLOGY"],"diploma in public health":["D","PUBLIC HEALTH"],"diploma in bacteriology":["D","BACTERIOLOGY"],"dip. in forensic medicine":["D","FORENSIC MEDICINE"],"m.d.laboratory medicine course":["M","LABORATORY MEDICINE"]};
function normCourse(raw){
  const hit=RAWMAP[raw.trim()]||RAWCANON.get(CANON(raw))||EXTRAMAP[CANON(raw)];
  if(hit)return {t:hit[0],n:hit[1],known:true};
  const k=KEY(raw);
  const dip=/\bDIPLOMA\b/.test(k);
  const n=k.replace(/^(?:(?:NBEMS|DNB|DIPLOMA|DIP|MD|MS|M D|M S)\s+)+/,'').replace(/ AND /g,' & ')||k;
  return {t:dip?'D':'M',n,known:false};
}
/* Interface-only grouping for the Cutoff page (the CSV is never altered): these course groups are treated as one speciality. */
const MERGE={'HOSPITAL ADMINISTRATION':'COMMUNITY HEALTH & HOSPITAL ADMINISTRATION','COMMUNITY HEALTH ADMINISTRATION':'COMMUNITY HEALTH & HOSPITAL ADMINISTRATION','NEURO SURGERY (DIRECT 6 YR)':'NEURO SURGERY','NEURO SURGERY (M.Ch.)':'NEURO SURGERY'};
const cmp=(a,b)=>a.localeCompare(b,undefined,{sensitivity:'base'})||(a<b?-1:a>b?1:0);
const sortNames=arr=>[...arr].sort(cmp);
const disp=s=>String(s).replace(/NBEMS/gi,'DNB');   // display only: NBEMS is shown as DNB

/* ================= DATASET (only the latest valid upload) ================= */
let DS=null;   // {rank:Int32Array,q:Int32Array,c:Int32Array,course:Int32Array,inst:Int32Array,raw:Int32Array,quotas,cats,courses:[{t,n}],insts,raws,byCourse,n,file,time}
const HEAD={rank:/^rank$/,quota:/quota/,institute:/institute/,course:/^course/,category:/categor/};

function buildDataset(rows,fileName){
  if(rows.length<2)throw new Error('The file has no data rows.');
  const hdr=rows[0].map(h=>h.toLowerCase().replace(/[^a-z]/g,''));
  const idx={},missing=[];
  const names={rank:'Rank',quota:'Allotted Quota',institute:'Allotted Institute',course:'Course',category:'Allotted Category'};
  for(const k in HEAD){const i=hdr.findIndex(h=>HEAD[k].test(h));if(i<0)missing.push(names[k]);else idx[k]=i;}
  if(missing.length)throw new Error('Required column(s) missing: '+missing.join(', ')+'.',{cause:{found:rows[0]}});
  const total=rows.length-1;
  const qMap=new Map(),cMap=new Map(),iMap=new Map(),rMap=new Map(),crsMap=new Map(),mMap=new Map();
  const quotas=[],cats=[],insts=[],raws=[],courses=[],mcourses=[];
  const rank=new Int32Array(total),qa=new Int32Array(total),ca=new Int32Array(total),co=new Int32Array(total),ia=new Int32Array(total),ra=new Int32Array(total),cm=new Int32Array(total);
  let n=0,skippedRank=0,skippedField=0,unknown=new Set(),nonint=0;
  const intern=(map,arr,v)=>{let k=map.get(v);if(k===undefined){k=arr.length;arr.push(v);map.set(v,k);}return k;};
  for(let r=1;r<rows.length;r++){
    const row=rows[r];
    const rs=(row[idx.rank]||'').replace(/[,\s]/g,'');
    const q=(row[idx.quota]||'').trim(),inst=(row[idx.institute]||'').trim(),crs=(row[idx.course]||'').trim(),cat=(row[idx.category]||'').trim();
    if(!/^\d+(\.0+)?$/.test(rs)){skippedRank++;continue;}
    const rv=Number(rs);
    if(!(rv>0)){skippedRank++;continue;}
    if(!q||!cat||!crs){skippedField++;continue;}
    const nc=normCourse(crs);
    if(!nc.known)unknown.add(crs);
    const ck=nc.t+'|'+nc.n;
    let cid=crsMap.get(ck);if(cid===undefined){cid=courses.length;courses.push({t:nc.t,n:nc.n});crsMap.set(ck,cid);}
    const mn=(nc.t==='M'&&MERGE[nc.n])||nc.n,mk=nc.t+'|'+mn;
    let mid=mMap.get(mk);if(mid===undefined){mid=mcourses.length;mcourses.push({t:nc.t,n:mn});mMap.set(mk,mid);}
    rank[n]=rv;qa[n]=intern(qMap,quotas,q);ca[n]=intern(cMap,cats,cat);co[n]=cid;cm[n]=mid;
    ia[n]=intern(iMap,insts,inst||'Institute not specified');ra[n]=intern(rMap,raws,crs);n++;
  }
  if(n===0)throw new Error('No valid allotment records found (every row had an invalid Rank or a missing Quota/Category/Course).');
  const counts=new Int32Array(courses.length);for(let i=0;i<n;i++)counts[co[i]]++;
  const byCourse=courses.map((_,i)=>new Int32Array(counts[i]));const fill=new Int32Array(courses.length);
  for(let i=0;i<n;i++){const c=co[i];byCourse[c][fill[c]++]=i;}
  const mcounts=new Int32Array(mcourses.length);for(let i=0;i<n;i++)mcounts[cm[i]]++;
  const byMCourse=mcourses.map((_,i)=>new Int32Array(mcounts[i]));const mfill=new Int32Array(mcourses.length);
  for(let i=0;i<n;i++){const c=cm[i];byMCourse[c][mfill[c]++]=i;}
  return {rank:rank.subarray(0,n),q:qa,c:ca,course:co,inst:ia,raw:ra,quotas,cats,courses,insts,raws,byCourse,mcourses,byMCourse,n,total,skippedRank,skippedField,unknown:[...unknown],file:fileName,time:new Date()};
}

/* Closing rank = max Rank among matching records; all records tied at that rank are returned (same record -> same institute) */
function closing(ci,qs,cs,mg){
  const ds=DS,list=(mg?ds.byMCourse:ds.byCourse)[ci];let max=-1,cnt=0,hits=[];
  for(let k=0;k<list.length;k++){
    const i=list[k];
    if(qs.has(ds.q[i])&&cs.has(ds.c[i])){
      cnt++;const r=ds.rank[i];
      if(r>max){max=r;hits=[i];}else if(r===max)hits.push(i);
    }
  }
  return cnt?{max,cnt,hits}:null;
}
/* Top-N distinct allotted ranks (highest first) among matching records; every rank keeps its own matching records. Cutoff page only. */
function topRanks(ci,qs,cs,k){
  const ds=DS,list=ds.byMCourse[ci],by=new Map();
  for(let x=0;x<list.length;x++){
    const i=list[x];
    if(qs.has(ds.q[i])&&cs.has(ds.c[i])){const r=ds.rank[i],a=by.get(r);a?a.push(i):by.set(r,[i]);}
  }
  return [...by.keys()].sort((a,b)=>b-a).slice(0,k).map(r=>({rank:r,hits:by.get(r)}));
}

/* ================= STATE (by name, survives re-upload) ================= */
const T={q:new Set(),c:new Set(),courses:new Set(),pick:new Map()};          // courses keyed "M|NAME"
const idxSet=(names,arr)=>{const s=new Set();arr.forEach((v,i)=>{if(names.has(v))s.add(i);});return s;};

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
  const qs=idxSet(T.q,ds.quotas),cs=idxSet(T.c,ds.cats);
  const sel=ds.mcourses.map((c,i)=>({c,i})).filter(x=>T.courses.has(ckey(x.c)));
  if(!qs.size||!cs.size||!sel.length){out.innerHTML='';return;}
  const sig=[...qs].sort().join(',')+'|'+[...cs].sort().join(',');TOP=[];
  const tags=a=>[...a].map(x=>`<span class="tag">${esc(x)}</span>`).join('');
  let html=`<div class="sumrow"><div><b>Quota</b>${tags([...qs].map(i=>ds.quotas[i]).sort(cmp))}</div><div><b>Category</b>${tags([...cs].map(i=>ds.cats[i]).sort(cmp))}</div></div><div class="cards">`;
  for(const {c,i} of sel){
    const r=closing(i,qs,cs,true);
    const type=c.t==='M'?'MD / MS / DNB':'DIPLOMA';
    html+=`<div class="card"><div class="chead"><span class="tag r">${type}</span><h3>${esc(c.n)}</h3></div>`;
    if(!r){html+=`<div class="lab">Closing rank</div><div class="big none">No Data Available</div></div>`;continue;}
    html+=`<div class="lab">Closing rank</div><div class="big">${fmt(r.max)}</div>`;
    html+=`<div class="lab">Allotted institute${r.hits.length>1?'s':''}</div>`;
    for(const h of r.hits)html+=recHTML(h);
    const nx=topRanks(i,qs,cs,10).slice(1);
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
function recHTML(h){const ds=DS;
  return `<div class="rec"><div class="inst">${esc(ds.insts[ds.inst[h]])}</div><dl class="kv"><dt>Course</dt><dd>${esc(disp(ds.raws[ds.raw[h]]))}</dd><dt>Quota</dt><dd>${esc(ds.quotas[ds.q[h]])}</dd><dt>Category</dt><dd>${esc(ds.cats[ds.c[h]])}</dd></dl></div>`;}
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
  $('v-cutoff').hidden=v!=='cutoff';$('v-ladder').hidden=v!=='ladder';$('v-u10k').hidden=v!=='u10k';$('v-demand').hidden=v!=='demand';
  $('h-word').textContent=v==='demand'?'demand':v==='u10k'?'branch analysis':v==='ladder'?'ladder':'cutoff';
  if(v==='u10k'){showU10k();return;}
  if(v==='demand'){showDemand();return;}
  if(!DS){selectRound(ROUNDS[0]);return;}
  if(v==='cutoff')renderCutoff();else renderLadder();
}
function closeNav(){document.querySelectorAll('.navmenu').forEach(m=>{m.hidden=true;m.previousElementSibling.setAttribute('aria-expanded','false');});}
document.querySelectorAll('.navbtn').forEach(b=>b.addEventListener('click',()=>{
  const m=b.nextElementSibling,open=m.hidden;closeNav();
  if(open){m.hidden=false;b.setAttribute('aria-expanded','true');m.style.left='';
    const r=m.getBoundingClientRect(),over=r.right-(document.documentElement.clientWidth-8);if(over>0)m.style.left=(-over)+'px';}
}));
document.addEventListener('click',e=>{if(!e.target.closest('.navdd')||e.target.closest('.navmenu a'))closeNav();});
/* Runs after the site's own router, which shows Home for any address it does not know. */
function toolRoute(){
  const h=location.hash.replace(/^#/,''),v=Object.prototype.hasOwnProperty.call(ROUTES,h)?ROUTES[h]:null;
  closeNav();closeMenus();
  $('tools').hidden=!v;
  $('nav-cutoffs').classList.toggle('active',v==='cutoff'||v==='ladder');
  $('nav-demand').classList.toggle('active',v==='demand');
  $('nav-analysis').classList.toggle('active',v==='u10k');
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
  const qs=idxSet(L.q,ds.quotas),cs=idxSet(L.c,ds.cats);
  if(!qs.size||!cs.size){card.hidden=true;fav.hidden=true;box.innerHTML='';return;}
  card.hidden=false;
  const qn=[...qs].map(i=>ds.quotas[i]).sort(cmp),cn=[...cs].map(i=>ds.cats[i]).sort(cmp);
  const pts=[];
  ds.mcourses.forEach((c,i)=>{
    const r=closing(i,qs,cs,true);
    if(r)pts.push({key:ckey(c),name:c.t==='D'?c.n+' · Diploma':c.n,t:c.t,max:r.max,cnt:r.cnt,wl:uIsHectic(c.n)?'Hectic':'Chill'});
  });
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
    const row=lEl('g',{tabindex:0,role:'img','aria-label':`${p.name} (${p.wl}): closing rank ${fmt(p.max)}${fav?', favourite':''}`},sv);row.style.outline='none';
    const hl=lEl('rect',{x:0,y:cy-rowH/2,width:W,height:rowH,fill:'#fff','fill-opacity':0},row);
    lEl('line',{x1:ml,x2:cx,y1:cy,y2:cy,stroke:'#3a3a3a','stroke-width':1.2,'stroke-dasharray':'2 3'},row);
    const star=lEl('text',{x:8,y:cy+4.5,fill:fav?'#8b7cff':'#555','font-size':14},row);star.textContent=fav?'★':'☆';
    const lbl=lEl('text',{x:ml-10,y:cy+4,'text-anchor':'end',fill:fav?'#fff':'#d6d6d6','font-size':narrow?10.5:11.5,'font-weight':fav?800:600},row);
    const wlT=' · '+p.wl,nm=Math.max(4,maxChars-wlT.length);
    lbl.textContent=p.name.length>nm?p.name.slice(0,nm-1)+'…':p.name;
    const wts=lEl('tspan',{fill:p.wl==='Hectic'?'#ff7a80':'#46d369','font-weight':700},lbl);wts.textContent=wlT;
    const glow=lEl('circle',{cx,cy,r:11,fill:'#8b7cff','fill-opacity':0},row);
    const dot=lEl('circle',{cx,cy,r:6,fill:dip?'#f5f5f7':'#8b7cff',stroke:dip?'#8b7cff':'#fff','stroke-width':dip?2.4:1.6},row);
    const val=lEl('text',{x:cx+13,y:cy+4,fill:'#f5f5f7','font-size':11.5,'font-weight':800},row);val.textContent=fmt(p.max);
    if(cx+13+val.getComputedTextLength()>W-4){val.setAttribute('x',cx-13);val.setAttribute('text-anchor','end');}
    const on=()=>{hl.setAttribute('fill-opacity',.06);glow.setAttribute('fill-opacity',.3);dot.setAttribute('r',8);
      tip.innerHTML=`<div class="n">${esc(p.name)}</div><div class="r">${fmt(p.max)}</div><div class="m">${dip?'Diploma':'MD / MS / DNB'} · ${p.wl} · ${fmt(p.cnt)} allotment${p.cnt===1?'':'s'}<br>Quota: ${esc(qn.join(', '))}<br>Category: ${esc(cn.join(', '))}<br>${fav?'★ In favourites · click to remove':'☆ Click to add to favourites'}</div>`;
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
const U={type:'ALL',sort:'rank',band:U_LIMIT,term:'',ds:null,rec:[],dup:0,inited:false};
const U_BANDS=[[10000,'Under 10K'],[20000,'Under 20K'],[30000,'Under 30K']];
const uClass=(t,raw)=>t==='D'?'D':/^\(NBEMS\)/i.test(raw)?'DNB':/^M\.S\./i.test(raw)?'MS':/^M\.D\./i.test(raw)?'MD':'OTH';   // course class from the original course text
/* Workload classification by typical RESIDENCY workload (in-house/emergency calls, OT/ICU/ward load, night shifts, duty hours),
   not by lifestyle after training. Every branch name in 1.csv is in exactly one set; a name not listed (e.g. a new course in a
   future file) is classified by keyword so that no branch is ever left out. */
const U_HECTIC=new Set(['CARDIO VASCULAR & THORACIC SURGERY (DIRECT 6 YR)','EMERGENCY MEDICINE','GENERAL MEDICINE','GENERAL SURGERY','NEURO SURGERY','OBSTETRICS & GYNAECOLOGY','ORTHOPAEDICS','PAEDIATRIC SURGERY (DIRECT 6 YR)','PAEDIATRICS','PLASTIC & RECONSTRUCTIVE SURGERY (DIRECT 6 YR)','TRAUMATOLOGY & SURGERY','TROPICAL MEDICINE']);
const U_CHILL=new Set(['ANAESTHESIOLOGY','ANATOMY','BIOCHEMISTRY','CLINICAL PATHOLOGY','COMMUNITY HEALTH & HOSPITAL ADMINISTRATION','COMMUNITY MEDICINE','DERMATOLOGY','DIABETOLOGY','ENT (OTORHINOLARYNGOLOGY)','FAMILY MEDICINE','FORENSIC MEDICINE','GERIATRIC MEDICINE','HEALTH ADMINISTRATION','IMMUNOHAEMATOLOGY & BLOOD TRANSFUSION','LABORATORY MEDICINE','MICROBIOLOGY','MPH EPIDEMIOLOGY','NUCLEAR MEDICINE','OPHTHALMOLOGY','PALLIATIVE MEDICINE','PATHOLOGY','PHARMACOLOGY','PHYSICAL MEDICINE & REHABILITATION','PHYSIOLOGY','PSYCHIATRY','PUBLIC HEALTH','RADIATION MEDICINE','RADIATION ONCOLOGY','RADIO DIAGNOSIS','RESPIRATORY MEDICINE','SPORTS MEDICINE','TB & CHEST DISEASES']);
const uIsHectic=n=>U_HECTIC.has(n)||(!U_CHILL.has(n)&&/SURGER|TRAUMA|CRITICAL|EMERGENCY|OBSTETRIC|GYNAE|ORTHO|PAEDIATRIC|GENERAL MEDICINE/.test(n));
function uPrepare(ds){
  const seen=new Set(),rec=[];let dup=0;
  ds.mcourses.forEach((mc,m)=>{
    const list=ds.byMCourse[m];
    for(let k=0;k<list.length;k++){
      const i=list[k],r=ds.rank[i];
      if(!(r>0&&r<U_LIMIT))continue;
      const key=r+'|'+ds.q[i];
      if(seen.has(key)){dup++;continue;}
      seen.add(key);rec.push({r,q:ds.quotas[ds.q[i]],c:ds.cats[ds.c[i]],m,k:uClass(mc.t,ds.raws[ds.raw[i]])});
    }
  });
  return {rec,dup};
}
function uBuildChips(){
  const bb=$('u-band');bb.innerHTML='';
  U_BANDS.forEach(([v,l])=>{const b=document.createElement('button');b.type='button';b.textContent=l;b.dataset.v=v;b.setAttribute('aria-pressed',U.band===v);bb.appendChild(b);});
}
function uRender(){
  const ds=U.ds;if(!ds||$('v-u10k').hidden)return;
  const out=$('u-out');
  const cnt=new Map();let total=0;
  for(const x of U.rec){
    if(x.r>=U.band||(U.type!=='ALL'&&x.k!==U.type))continue;
    cnt.set(x.m,(cnt.get(x.m)||0)+1);total++;
  }
  if(!total){out.innerHTML='<div class="nodata">No Data Available</div>';return;}
  const pct=n=>(n/total*100).toFixed(2)+'%';
  const term=U.term.trim().toLowerCase();
  let html=`<div class="u-kpis"><div class="u-kpi"><b>Total candidates</b><span>${fmt(total)}</span><small>Rank below ${fmt(U.band)} · Round 1</small></div></div>`;
  // Two independent rankings (Hectic / Chill). Each branch belongs to exactly one group; within a group the branch rank is by
  // number of candidates, highest = 1 (equal counts share a rank). Percentages are of all candidates in the selected rank range.
  const all=[...cnt].map(([m,n])=>({m,n,name:ds.mcourses[m].n,t:ds.mcourses[m].t,hectic:uIsHectic(ds.mcourses[m].n)}));
  for(const [title,flag] of [['All Branches',null]]){
    const grp=all.filter(x=>flag===null||x.hectic===flag).sort((a,b)=>b.n-a.n||cmp(a.name,b.name));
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
      html+=`<tr><td><span class="u-rk${x.rank===1?' top':''}">${x.rank}</span></td><td><span class="u-bname">${esc(x.name)}</span> <span class="tag${x.t==='D'?' r':''}">${type}</span> <span class="tag ${x.hectic?'wl-h':'wl-c'}">${x.hectic?'Hectic':'Chill'}</span></td><td class="num">${fmt(x.n)}</td><td class="num">${pct(x.n)}</td><td class="barcol"><div class="u-bar"><i style="width:${(x.n/maxn*100).toFixed(1)}%"></i></div></td></tr>`;
    }
    html+=`</tbody><tfoot><tr><td></td><td>${rows.length===grp.length?'Total':'Shown ('+rows.length+' of '+grp.length+' branches)'}</td><td class="num">${fmt(shown)}</td><td class="num">${pct(shown)}</td><td class="barcol"></td></tr></tfoot></table></div></div>`;
  }
  out.innerHTML=html;
}
async function showU10k(){
  if(!U.ds){
    say('','Loading Round 1 data…');
    try{
      const ds=await loadRound(ROUNDS.find(r=>r.n===1));
      const p=uPrepare(ds);U.ds=ds;U.rec=p.rec;U.dup=p.dup;
    }catch(err){say('err','Round 1 could not be loaded — '+err.message);return;}
    $('x-msg').hidden=true;
  }
  uBuildChips();
  if(view==='u10k')uRender();
}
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
const D={q:new Set(),c:new Set(),init:false,fav:new Set(LS.get('seatwise_demand_fav')),ds:null};
function dClosing(ds,ci,qs,cs){
  const list=ds.byMCourse[ci];let max=-1,cnt=0;
  for(let k=0;k<list.length;k++){
    const i=list[k];
    if(qs.has(ds.q[i])&&cs.has(ds.c[i])){cnt++;const r=ds.rank[i];if(r>max)max=r;}
  }
  return cnt?{max,cnt}:null;
}
const dFmt=v=>v>=100?fmt(Math.round(v)):v>=1?v.toFixed(2):v.toPrecision(3);
function dDec(step){let d=0;while(d<10&&Math.abs(step*Math.pow(10,d)-Math.round(step*Math.pow(10,d)))>1e-9)d++;return d;}
async function showDemand(){
  if(!D.ds){
    say('','Loading Round 1 data…');
    try{D.ds=await loadRound(ROUNDS.find(r=>r.n===1));}
    catch(err){say('err','Round 1 could not be loaded — '+err.message);return;}
    $('x-msg').hidden=true;
  }
  if(view==='demand')buildDemand();
}
function buildDemand(){
  const ds=D.ds;if(!ds)return;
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
  if(!D.ds||$('v-demand').hidden)return;
  const ds=D.ds;
  $('d-qc').textContent=D.q.size+' selected';$('d-cc').textContent=D.c.size+' selected';
  const card=$('d-card'),box=$('d-box'),fav=$('d-fav');$('d-tip').classList.remove('on');$('d-ftip').classList.remove('on');
  const qs=new Set(),cs=new Set();
  ds.quotas.forEach((v,i)=>{if(D.q.has(v))qs.add(i);});ds.cats.forEach((v,i)=>{if(D.c.has(v))cs.add(i);});
  if(!qs.size||!cs.size){card.hidden=true;fav.hidden=true;box.innerHTML='';return;}
  card.hidden=false;
  const qn=[...qs].map(i=>ds.quotas[i]).sort(cmp),cn=[...cs].map(i=>ds.cats[i]).sort(cmp);
  const pts=[];
  ds.mcourses.forEach((c,i)=>{
    const r=dClosing(ds,i,qs,cs);
    if(r)pts.push({key:ckey(c),name:c.t==='D'?c.n+' · Diploma':c.n,t:c.t,max:r.max,cnt:r.cnt,dem:r.cnt/r.max*100,wl:uIsHectic(c.n)?'Hectic':'Chill'});
  });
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
    const row=lEl('g',{tabindex:0,role:'img','aria-label':`${p.name} (${p.wl}): demand ${dFmt(p.dem)}, ${fmt(p.cnt)} seats, cutoff rank ${fmt(p.max)}${fav?', in custom list':''}`},sv);row.style.outline='none';
    const hl=lEl('rect',{x:0,y:cy-rowH/2,width:W,height:rowH,fill:'#fff','fill-opacity':0},row);
    lEl('line',{x1:ml,x2:cx,y1:cy,y2:cy,stroke:'#3a3a3a','stroke-width':1.2,'stroke-dasharray':'2 3'},row);
    const star=lEl('text',{x:8,y:cy+4.5,fill:fav?'#8b7cff':'#555','font-size':14},row);star.textContent=fav?'★':'☆';
    const lbl=lEl('text',{x:ml-10,y:cy+4,'text-anchor':'end',fill:fav?'#fff':'#d6d6d6','font-size':narrow?10.5:11.5,'font-weight':fav?800:600},row);
    const wlT=' · '+p.wl,nm=Math.max(4,maxChars-wlT.length);
    lbl.textContent=p.name.length>nm?p.name.slice(0,nm-1)+'…':p.name;
    const wts=lEl('tspan',{fill:p.wl==='Hectic'?'#ff7a80':'#46d369','font-weight':700},lbl);wts.textContent=wlT;
    const glow=lEl('circle',{cx,cy,r:11,fill:'#8b7cff','fill-opacity':0},row);
    const dot=lEl('circle',{cx,cy,r:6,fill:dip?'#f5f5f7':'#8b7cff',stroke:dip?'#8b7cff':'#fff','stroke-width':dip?2.4:1.6},row);
    const val=lEl('text',{x:cx+13,y:cy+4,fill:'#f5f5f7','font-size':11.5,'font-weight':800},row);val.textContent=dFmt(p.dem);
    if(cx+13+val.getComputedTextLength()>W-4){val.setAttribute('x',cx-13);val.setAttribute('text-anchor','end');}
    const on=()=>{hl.setAttribute('fill-opacity',.06);glow.setAttribute('fill-opacity',.3);dot.setAttribute('r',8);
      tip.innerHTML=`<div class="n">${esc(p.name)}</div><div class="r">${dFmt(p.dem)}</div><div class="m">${dip?'Diploma':'MD / MS / DNB'} · ${p.wl}<br>Seats: ${fmt(p.cnt)} · Cutoff rank: ${fmt(p.max)}<br>Quota: ${esc(qn.join(', '))}<br>Category: ${esc(cn.join(', '))}<br>${fav?'★ In custom list · click to remove':'☆ Click to add to custom list'}</div>`;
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
  const b=e.target.closest('[data-da]');if(!b||!D.ds)return;
  const [w,m]=b.dataset.da.split('-'),on=m==='all',ds=D.ds;
  const setAll=(set,arr)=>{on?arr.forEach(x=>set.add(x)):arr.forEach(x=>set.delete(x));};
  if(w==='q')setAll(D.q,ds.quotas);else setAll(D.c,ds.cats);
  buildDemand();
});
let drz;window.addEventListener('resize',()=>{clearTimeout(drz);drz=setTimeout(renderDemand,120);});

/* ================= data: Round 1 = 1.csv, downloaded only when one of these pages is first opened ================= */
const ROUNDS=[{n:1,label:'Round 1',url:'1.csv'}];
const CACHE=new Map();
function say(kind,main){const m=$('x-msg');m.hidden=false;m.className='xmsg '+kind;m.textContent=main;}
async function loadRound(r){
  if(!CACHE.has(r.n)){
    let resp;
    try{resp=await fetch(r.url,{cache:'no-cache'});}   // revalidates with the server, so a newer file is used on reload
    catch(e){throw new Error('could not download '+r.url+'. Check your connection; also note this page must be opened from a web server, not directly from a local file.');}
    if(!resp.ok)throw new Error('could not download '+r.url+' (HTTP '+resp.status+'). Make sure it sits next to this page.');
    const text=await resp.text();
    if(!text.trim())throw new Error(r.url+' is empty.');
    const ds=buildDataset(parseCSV(text),r.label);
    CACHE.set(r.n,ds);
    const skipped=ds.skippedRank+ds.skippedField;
    if(skipped)console.warn(r.label+': '+skipped+' row(s) could not be used');
    if(ds.unknown.length)console.warn(r.label+': course names outside the known list:',ds.unknown);
  }
  return CACHE.get(r.n);
}
let loading=false;
async function selectRound(r){
  if(loading)return;
  loading=true;
  say('','Loading '+r.label+' data…');
  let ds;
  try{ds=await loadRound(r);}catch(err){say('err',r.label+' could not be loaded — '+err.message);loading=false;return;}
  DS=ds;loading=false;
  $('x-msg').hidden=true;
  T.q.add(ds.quotas.includes('All India')?'All India':sortNames(ds.quotas)[0]);T.c.add(ds.cats.includes('Open')?'Open':sortNames(ds.cats)[0]);
  buildCutoff();buildLadder();
  if(!$('tools').hidden)show(view);
}
toolRoute();

})();
