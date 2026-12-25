const fs=require("fs"),L=require("./lib2.cjs"),D=__dirname+"/../course/raw/";
const [,,day,region,N,lagArg]=process.argv, LAG=(+(lagArg||7))*6e4, M=6e4;
let seed=[...(day+region)].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7);
const rnd=()=>{seed=(seed+0x6D2B79F5)>>>0;let t=seed;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296};
const inR={FL:c=>c.lat>=24.5&&c.lat<=31&&c.lon>=-88&&c.lon<=-79.5,NW:c=>c.lat>=40&&c.lon<=-116,US:()=>true}[region];
// rows -> scans by radar and time, each through the app's own parser
const by=new Map();
for(let i=0;i<12;i++){const f=D+day+"-"+i+".csv";if(!fs.existsSync(f))continue;
 for(const l of fs.readFileSync(f,"utf8").split("\n")){const c=l.split(",");if(c.length<18||!/^\d{12}$/.test(c[0]))continue;
  const k=c[2]+c[0];if(!by.has(k))by.set(k,new Map());
  by.get(k).set(c[1],{type:"Feature",geometry:{type:"Point",coordinates:[+c[17],+c[16]]},properties:{nexrad:c[2],storm_id:c[1],valid:c[0],tvs:c[5],meso:c[6],posh:c[7],poh:c[8],max_size:c[9],vil:c[10],max_dbz:c[11],max_dbz_height:c[12],top:c[13],drct:c[14],sknt:c[15],azimuth:c[3],range:c[4]}});}}
const scans=new Map();const all=[];
for(const [k,m] of by){const cells=L.parseNexradAttr({type:"FeatureCollection",features:[...m.values()]},{maxAgeMin:0});if(!cells.length)continue;
 for(const c of cells){c.ms=Date.parse(c.time);c.strong=L.isNotableCell(c)||L.cellSeverity(c)>=1||L.cellDanger(c)>=2;all.push(c)}
 const r=cells[0].radar;if(!scans.has(r))scans.set(r,[]);scans.get(r).push({ms:cells[0].ms,cells});}
for(const s of scans.values())s.sort((a,b)=>a.ms-b.ms);
all.sort((a,b)=>a.ms-b.ms);
const first=new Map(),seen=new Map(); // first sight of a name without a gap over 20 min
for(const c of all){const p=seen.get(c.id);c.born=p&&c.ms-p.ms<=20*M?p.born:c;seen.set(c.id,c)}
const t0=all[0].ms,t1=all.at(-1).ms;
const list=T=>{const o=[];for(const s of scans.values()){let lo=0,hi=s.length;while(lo<hi){const m=(lo+hi)>>1;s[m].ms<=T-LAG?lo=m+1:hi=m}const x=s[lo-1];if(x&&T-x.ms<=45*M)o.push(...x.cells)}return o};
const lo=ms=>{let a=0,b=all.length;while(a<b){const m=(a+b)>>1;all[m].ms<=ms?a=m+1:b=m}return a};
const out=[];let tries=0,got=0;const step=5*M;
const cache=new Map(),lst=T=>{if(!cache.has(T))cache.set(T,list(T));return cache.get(T)};
while(got<+N&&tries++<+N*20){
 const s=Math.ceil((t0+60*M+rnd()*(t1-t0-300*M))/step)*step;
 const src=lst(s).filter(c=>c.strong&&inR(c));if(!src.length)continue;
 const c0=src[Math.floor(rnd()*src.length)],p=L.destination(c0,rnd()*360,120*Math.sqrt(rnd()));got++;
 const near=c=>Math.abs(c.lat-p.lat)<2.3&&Math.abs(c.lon-p.lon)<3.6;
 const fut=[];for(let i=lo(s);i<all.length&&all[i].ms<=s+240*M;i++){const c=all[i];if(c.strong&&Math.abs(c.lat-p.lat)<.2){const km=L.haversineKm(c,p);if(km<=16.1)fut.push([c,km])}}
 for(let j=0;j<=36;j++){const T=s+j*step,cells=lst(T).filter(near);
  const is=L.stormsNear(cells,p,T);let dn=999;for(const c of cells)if(c.strong)dn=Math.min(dn,L.haversineKm(L.placeNow(c,T),p));
  let m=999,kind=9,wait=0;for(const [c,km] of fut)if(c.ms>T&&c.ms<=T+60*M){m=Math.min(m,km);if(km<=10){
    if(!wait)wait=(c.ms-T)/M;const l=cells.find(x=>x.id===c.id&&x.ms>=c.born.ms);
    const k=l?(l.strong?1:2):cells.some(x=>x.strong&&c.born.ms>=x.ms&&L.haversineKm(L.placeNow(x,c.born.ms),c.born)<=10)?3:4;kind=Math.min(kind,k)}}
  let why="",uk=999;if(is.is==="unsure"){const ks=new Set();for(const c of cells)if(c.strong){const k=L.stormCourse(c,p,T);if(!k)continue;const d=L.haversineKm(c,p);if((k.kind==="unknown"||k.kind==="old")&&d<=160||k.kind==="slow"&&d<=40){ks.add(k.kind);uk=Math.min(uk,d)}}why=[...ks].sort().join("+")}
  const alt=[40,60,80,120].map(R=>is.is==="unsure"?L.stormsNear(cells.filter(c=>{if(L.haversineKm(c,p)<=R)return true;const k=L.stormCourse(c,p,T);return !k||(k.kind!=="unknown"&&k.kind!=="old")}),p,T).is:is.is);
  out.push([day,region,got,(s-t0)/36e5|0,j,is.is,dn.toFixed(0),m.toFixed(1),kind,wait,why,uk.toFixed(0),is.n||0,...alt].join(","))}
}
fs.writeFileSync(__dirname+`/why/${region}-${day}${lagArg?"-"+lagArg:""}.csv`,out.join("\n")+"\n");console.log(day,region,"rows",all.length,"stretches",got);
