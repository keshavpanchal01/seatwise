/* Turns the rank file (1.csv) into the compact summary the server stores. Runs on the owner page, in the owner's browser.
   The parsing, course grouping and counting rules are the site's original ones, moved here unchanged. It contains no data. */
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

const uClass=(t,raw)=>t==='D'?'D':/^\(NBEMS\)/i.test(raw)?'DNB':/^M\.S\./i.test(raw)?'MS':/^M\.D\./i.test(raw)?'MD':'OTH';   // course class from the original course text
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

const U_LIMIT=30000,BANDS=[10000,20000,30000],TYPES=['ALL','MD','DNB','MS','D'],TOPN=10;
export function buildPack(text){
  const ds=buildDataset(parseCSV(text),'Round 1');
  // For every speciality x quota x category: how many allotments, and the 10 highest distinct ranks with their records.
  const cells=new Map();
  ds.mcourses.forEach((mc,m)=>{for(const i of ds.byMCourse[m]){
    const k=m+'|'+ds.q[i]+'|'+ds.c[i];let cell=cells.get(k);
    if(!cell){cell={m,q:ds.q[i],c:ds.c[i],n:0,by:new Map()};cells.set(k,cell);}
    cell.n++;const r=ds.rank[i],a=cell.by.get(r);a?a.push(i):cell.by.set(r,[i]);
  }});
  const out=[...cells.values()].map(x=>[x.m,x.q,x.c,x.n,[...x.by.keys()].sort((a,b)=>b-a).slice(0,TOPN)
    .map(r=>[r,x.by.get(r).flatMap(i=>[i,ds.inst[i],ds.raw[i]])])]);
  const p=uPrepare(ds),branches={};
  for(const band of BANDS){branches[band]={};for(const type of TYPES){
    const cnt=new Map();for(const x of p.rec){if(x.r>=band||(type!=='ALL'&&x.k!==type))continue;cnt.set(x.m,(cnt.get(x.m)||0)+1);}
    branches[band][type]=[...cnt];
  }}
  const report={rows:ds.n,skipped:ds.skippedRank+ds.skippedField,unknownCourses:ds.unknown};
  return {pack:{v:1,rows:ds.n,quotas:ds.quotas,cats:ds.cats,mcourses:ds.mcourses,insts:ds.insts,raws:ds.raws,cells:out,branches},report};
}
