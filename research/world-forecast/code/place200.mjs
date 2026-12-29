// 200 different places in one minute, one every 300 ms, read straight from the public store.
import { OmFileReader, OmDataType } from '@openmeteo/file-reader'
import { readFileSync } from 'node:fs'
const B='https://openmeteo.s3.amazonaws.com/data_run/'; const N=2560, D=Math.PI/180
const lat=[],nx=[],off=[]; for(let k=1,o=0;k<=N;k++){const th=Math.PI*(4*k-1)/(4*N+2); lat.push(90-(th+1/(8*N*N)/Math.tan(th))/D); const n=16+4*Math.min(k,N+1-k); nx.push(n); off.push(o); o+=n}
const near=la=>Math.min(N-1,Math.max(0,[-2,-1,0,1,2].map(d=>Math.round((90-la)/180*N-.5)+d).filter(j=>j>=0&&j<N).reduce((a,b)=>Math.abs(lat[a]-la)<=Math.abs(lat[b]-la)?a:b)))
const G={ecmwf_ifs:(la,lo)=>{const j=near(la);return[0,off[j]+Math.round((((lo%360)+360)%360)/(360/nx[j]))%nx[j]]}, ncep_gfs013:(la,lo)=>[Math.round((la+89.912125)/0.11714935),Math.round((lo+180)/0.1171875)%3072]}
const V={ecmwf_ifs:'temperature_2m dew_point_2m wind_u_component_10m wind_v_component_10m wind_gusts_10m precipitation cloud_cover snowfall_water_equivalent visibility'.split(' '),ncep_gfs013:['uv_index']}
let req=0,bytes=0,bad=0
class Range_{constructor(u){this.u=u;this.k=new Map()} // the file's head, tail and what was read before stays in memory for a while
  async count(){return this.n??=(async()=>{req++;const r=await fetch(this.u,{method:'HEAD'});if(!r.ok)throw Error(r.status);return Number(r.headers.get('content-length'))})()}
  async getBytes(o,s){const k=o+'-'+s;if(!this.k.has(k)){const p=(async()=>{req++;const r=await fetch(this.u,{headers:{Range:`bytes=${o}-${o+s-1}`}});if(r.status!==206){bad++;throw Error('answer '+r.status)}const b=new Uint8Array(await r.arrayBuffer());bytes+=b.length;return b})();if(s>65536)return p;this.k.set(k,p);p.catch(()=>this.k.delete(k))}return this.k.get(k)}
  async close(){}}
const open=new Map(), run={}
const file=(m,v)=>{const u=`${B}${m}/${run[m]}/${v}.om`;if(!open.has(u))open.set(u,OmFileReader.create(new Range_(u)));return open.get(u)}
async function latest(m){req++;const j=await(await fetch(`${B}${m}/latest.json`)).json();const t=j.reference_time;run[m]=`${t.slice(0,4)}/${t.slice(5,7)}/${t.slice(8,10)}/${t.slice(11,13)}00Z`;return j.valid_times}
async function place(la,lo){const out={};await Promise.all(Object.keys(V).flatMap(m=>V[m].map(async v=>{const f=await file(m,v),d=f.getDimensions(),[j,i]=G[m](la,lo);out[v]=await f.read({type:OmDataType.FloatArray,ranges:[{start:j,end:j+1},{start:i,end:i+1},{start:0,end:d[2]}]})})));return out}
const P=readFileSync(new URL('../stations.csv',import.meta.url),'utf8').trim().split('\n').slice(1).map(l=>{const m=l.match(/,(-?\d+\.?\d*),(-?\d+\.?\d*),(-?\d+\.?\d*),[^,]*,[^,]*,[A-Z]\w+\/[^,]*,/);return m&&{la:+m[1],lo:+m[2]}}).filter(Boolean)
const pick=P.filter((_,i)=>i%2===0).slice(0,200), pct=(a,p)=>a.sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(p*a.length))]
let t=performance.now(); await Promise.all(Object.keys(V).map(latest)); console.log('newest runs',run,'ms',Math.round(performance.now()-t))
t=performance.now(); const first=await place(28.58,77.2); console.log('first place, everything cold: ms',Math.round(performance.now()-t),'requests',req,'KB',Math.round(bytes/1e3),'steps',first.temperature_2m.length,'T',[...first.temperature_2m.slice(0,6)].map(x=>x.toFixed(1)).join(' '))
const r0=req,b0=bytes,ms=[]; let fail=0; const T=performance.now(),cpu=process.cpuUsage()
await Promise.all(pick.map((p,k)=>new Promise(ok=>setTimeout(async()=>{const s=performance.now();try{await place(p.la,p.lo);ms.push(performance.now()-s)}catch(e){fail++;console.log(String(e).slice(0,100))}ok()},k*300))))
const c=process.cpuUsage(cpu); console.log('places',pick.length,'answered',ms.length,'failed',fail,'in s',((performance.now()-T)/1e3).toFixed(1)); console.log('ms: half within',Math.round(pct(ms,.5)),'95 %',Math.round(pct(ms,.95)),'slowest',Math.round(pct(ms,1)),'| a place: requests',((req-r0)/ms.length).toFixed(1),'KB',((bytes-b0)/ms.length/1e3).toFixed(1),'| cpu ms',((c.user+c.system)/1e3/ms.length).toFixed(1),'| memory MB',Math.round(process.memoryUsage().rss/1e6),'| refused',bad)
