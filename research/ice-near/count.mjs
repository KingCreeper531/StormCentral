import fs from "node:fs"; import {reportsNear,reportedNear,isIce,isThunder,isWetThere} from "./code.mjs";
const [,,m,...states]=process.argv; const out=[]; let hoursAll=0; const own={ice:0,iceHeard:0};
const FALL=/^(\+|-)?(FZ|TS|SH)?(DZ|RA|SN|SG|IC|PL|GR|GS|UP)+$|^(\+|-)?TS/;
for(const st of states){
 const raw=fs.readFileSync(`m/${st}-${m}-raw.csv`,"utf8").split("\n").slice(1); const info={};
 for(const l of raw){const a=l.split(","); if(a.length<6) continue; const [id,,lon,lat,el]=a; const me=a.slice(5).join(","); const o=(info[id]??={id,lat:+lat,lon:+lon,elevM:+el,ok:false}); if(/\bAO2\b/.test(me)&&!/PWINO/.test(me)) o.ok=true;}
 const S={}; for(const l of fs.readFileSync(`m/${st}-${m}.csv`,"utf8").split("\n").slice(1)){const [id,v,wx,tf]=l.split(","); if(!info[id]?.ok) continue; (S[id]??=[]).push([Date.parse(v.replace(" ","T")+":00Z"),(wx||"").split(" ").filter(x=>FALL.test(x)).join(" "),tf===""?null:(+tf-32)/1.8,wx||""]);}
 const ids=Object.keys(S); for(const i of ids) S[i].sort((a,b)=>a[0]-b[0]);
 const near=(a)=>ids.filter(b=>b!==a&&Math.hypot(info[a].lat-info[b].lat,(info[a].lon-info[b].lon)*Math.cos(info[a].lat/57.3))*111<=41);
 const last=(arr,t)=>{let lo=0,hi=arr.length;while(lo<hi){const k=(lo+hi)>>1;arr[k][0]<=t?lo=k+1:hi=k;}return arr[lo-1];};
 const all=ids.flatMap(i=>[S[i][0][0],S[i].at(-1)[0]]); const T0=Math.ceil(Math.min(...all)/36e5)*36e5,T1=Math.max(...all);
 for(const p of ids){const nb=near(p); if(!nb.length) continue; for(let h=T0;h<T1;h+=36e5) for(const phi of [0,30,45]){const t=h+phi*6e4; const b=last(S[p],t+10*6e4); if(!b||Math.abs(b[0]-t)>10*6e4) continue; const c=S[p].filter?last(S[p],t):null; const truth=(c&&Math.abs(c[0]-t)<=Math.abs(b[0]-t))?c:b;
  const ap=[]; for(const q of nb){const r=last(S[q],t); if(r&&t-r[0]<=75*6e4) ap.push({id:q,town:q,at:r[0],falls:r[1],lat:info[q].lat,lon:info[q].lon,elevM:info[q].elevM});} if(!ap.length) continue; hoursAll++;
  const pl={lat:info[p].lat,lon:info[p].lon,elevM:info[p].elevM}; const rn=reportsNear(ap,pl,t); const rep=reportedNear(ap,pl,t,truth[2]); const g=truth[1];
  const tr={ice:/FZ|PL/.test(g)?1:0,fz:/FZ/.test(g)?1:0,any:g.split(" ").some(x=>/DZ|RA|SN|SG|IC|PL|GR|GS|UP/.test(x))?1:0,ts:/TS/.test(g)?1:0,vc:/VCTS/.test(truth[3])?1:0};
  const nr=ap.map(a=>({a,km:111.2*Math.hypot(a.lat-pl.lat,(a.lon-pl.lon)*Math.cos(pl.lat/57.3)),age:(t-a.at)/6e4,dz:Math.abs(a.elevM-pl.elevM)})).filter(x=>x.km<=40).sort((x,y)=>x.km-y.km); nr.forEach((x,k)=>x.rank=k+1);
  const pick=re=>{const x=nr.find(x=>re.test(x.a.falls)); return x?{id:x.a.id,km:+x.km.toFixed(1),age:Math.round(x.age),dz:Math.round(x.dz),rank:x.rank,f:x.a.falls}:null;};
  const c0={ice:pick(/FZ/),pl:pick(/PL/),ts:pick(/TS/)}; const near1=nr[0]&&nr[0].a.falls!=="";
  const row={st,p,t,phi,lat:pl.lat,lon:pl.lon,temp:truth[2],what:rep?.what??null,named:rep?t<=rep.named:false,...c0,wet:!!nr.find(x=>x.a.falls),n:nr.length,T:tr,g};
  if(c0.ice||c0.pl||c0.ts||tr.ice||tr.ts) out.push(row); else if(Math.random()<0.004) out.push({...row,base:1}); }} console.log(st,ids.length); }
fs.writeFileSync(`cases-${m}.json`,JSON.stringify(out)); const n=k=>out.filter(k).length; console.log("looks",hoursAll,"ice near",n(x=>x.ice),"pl",n(x=>x.pl),"ts",n(x=>x.ts),"own fz",n(x=>x.T.fz),"own pl",n(x=>/PL/.test(x.g)),"own ts",n(x=>x.T.ts),"base",n(x=>x.base),"hours",new Set(out.map(x=>Math.floor(x.t/36e5))).size);
