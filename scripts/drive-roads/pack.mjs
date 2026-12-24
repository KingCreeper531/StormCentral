// Joins the pieces build.py left in ./flat into a graph of junctions and stretches, and writes the file the drive server
// reads (drive-server/roads.ts): node pack.mjs <file>, in the folder build.py worked in.
// A stretch's time is the posted speed's, 5 % more off the motorways, and 2 seconds for each junction: set on 15 trips
// with published driving times and checked on 15 others (drive-weather/README.md; check.ts does it again).
// flat pieces -> contracted graph. selection: which secondary roads are in
import fs from "node:fs";
const T={i4:Int32Array,f4:Float32Array,u1:Uint8Array,u2:Uint16Array};const rd=(n,t)=>{const b=fs.readFileSync("flat/"+n);return new T[t](b.buffer,b.byteOffset,b.length/T[t].BYTES_PER_ELEMENT)};
function build(sel="ref",{shut=false,links=true}={}){
 const t0=performance.now();const meta=JSON.parse(fs.readFileSync("flat/meta.json"));const a=rd("a","i4"),b=rd("b","i4"),l=rd("l","f4"),cl=rd("cl","u1"),link=rd("link","u1"),vf=rd("vf","f4"),vb=rd("vb","f4"),j=rd("j","u2"),ref=rd("ref","i4"),rk=rd("rk","u1"),sh=rd("shut","u1"),st=rd("st","u1"),goff=rd("goff","i4"),g=rd("g","f4");
 const m=a.length,n=meta.n;const use=new Uint8Array(m);for(let e=0;e<m;e++){if(shut&&sh[e])continue;if(cl[e]<=2)use[e]=1;else if(cl[e]===3)use[e]=sel==="all"?1:sel==="ref"?(meta.refs[ref[e]]!==""||link[e]?1:0):0}
 // largest strongly connected part (forward and backward reach of a node on I-70)
 let alive=use;const adj=()=>{const d=new Int32Array(n+1);for(let e=0;e<m;e++)if(use[e]){d[a[e]+1]++;d[b[e]+1]++}for(let i=0;i<n;i++)d[i+1]+=d[i];const f=new Int32Array(d[n]);const p=d.slice(0,n);for(let e=0;e<m;e++)if(use[e]){f[p[a[e]]++]=e;f[p[b[e]]++]=e}return[d,f]};
 let [d,f]=adj();let s=-1;for(let e=0;e<m;e++)if(use[e]&&cl[e]===0&&meta.refs[ref[e]]==="I 70"){s=a[e];break}
 const reach=back=>{const r=new Uint8Array(n);const q=[s];r[s]=1;while(q.length){const x=q.pop();for(let k=d[x];k<d[x+1];k++){const e=f[k];const fw=a[e]===x;const y=fw?b[e]:a[e];const ok=(fw!==back)?(fw?vf[e]:vb[e])>0:(fw?vb[e]:vf[e])>0;if(!r[y]&&(back?((fw?vb[e]:vf[e])>0):((fw?vf[e]:vb[e])>0))){r[y]=1;q.push(y)}}}return r};
 const A=reach(false),B=reach(true);let lost=0,kept=0;for(let e=0;e<m;e++)if(use[e]){if(A[a[e]]&&B[a[e]]&&A[b[e]]&&B[b[e]])kept+=l[e];else{use[e]=0;lost+=l[e]}}
 [d,f]=adj();
 // contraction: a node with two pieces that only passes through
 const through=new Uint8Array(n);for(let x=0;x<n;x++){if(d[x+1]-d[x]!==2)continue;const e=f[d[x]],h=f[d[x]+1];if(e===h)continue;const inE=a[e]===x?vb[e]>0:vf[e]>0,outE=a[e]===x?vf[e]>0:vb[e]>0,inH=a[h]===x?vb[h]>0:vf[h]>0,outH=a[h]===x?vf[h]>0:vb[h]>0;if((inE&&outE&&inH&&outH)||(inE&&outH&&!outE&&!inH)||(inH&&outE&&!outH&&!inE))through[x]=1}
 const done=new Uint8Array(m),E=[];const id=new Int32Array(n).fill(-1);let N=0;const nid=x=>id[x]<0?(id[x]=N++):id[x];const nodes=[];
 const walk=(x0,e0)=>{let x=x0,e=e0;const ps=[];for(;;){done[e]=1;const fw=a[e]===x;ps.push(fw?e:~e);x=fw?b[e]:a[e];if(!through[x]||x===x0)break;const p=f[d[x]]===e?f[d[x]+1]:f[d[x]];if(done[p])break;e=p}
  let fwd=true,bwd=true,tm=0,to=0,bm=0,bo=0,L=0,J=0;for(const q of ps){const r=q<0,e=r?~q:q;const F=r?vb[e]:vf[e],K=r?vf[e]:vb[e];if(!(F>0))fwd=false;if(!(K>0))bwd=false;const motor=cl[e]===0;if(F>0){if(motor)tm+=l[e]/F*3.6;else to+=l[e]/F*3.6}if(K>0){if(motor)bm+=l[e]/K*3.6;else bo+=l[e]/K*3.6}L+=l[e];if(!motor)J+=j[e]}
  E.push({u:nid(x0),v:nid(x),fwd,bwd,tm,to,bm,bo,L,J,ps})};
 for(let x=0;x<n;x++)if(!through[x])for(let k=d[x];k<d[x+1];k++)if(!done[f[k]])walk(x,f[k]);
 const lat=new Float64Array(N),lon=new Float64Array(N);for(const x of E){const p=x.ps[0],q=x.ps.at(-1);const e=p<0?~p:p,h=q<0?~q:q;const i=p<0?goff[e+1]-1:goff[e],o=q<0?goff[h]:goff[h+1]-1;lon[x.u]=g[2*i];lat[x.u]=g[2*i+1];lon[x.v]=g[2*o];lat[x.v]=g[2*o+1]}
 return{N,E,lat,lon,meta,ref,st,cl,goff,g,l,ms:performance.now()-t0,kept:kept/1e3,lost:lost/1e3}}
const out=process.argv[2]??"roads.bin";
const G=build("all");const{N,E}=G;const am=1,ao=1.05,bj=2;const A=E.reduce((n,e)=>n+(e.fwd?1:0)+(e.bwd?1:0),0);
// edges sorted by u; arcs out: to, seconds*2 (u16, capped by splitting is not needed: check), edge
const F=E.map((e,i)=>({f:e.fwd?e.tm*am+e.to*ao+e.J*bj:0,b:e.bwd?e.bm*am+e.bo*ao+e.J*bj:0}));let mx=0;for(const x of F)mx=Math.max(mx,x.f,x.b);
const deg=new Uint32Array(N+1),rdeg=new Uint32Array(N+1);for(const e of E){if(e.fwd){deg[e.u+1]++;rdeg[e.v+1]++}if(e.bwd){deg[e.v+1]++;rdeg[e.u+1]++}}for(let i=0;i<N;i++){deg[i+1]+=deg[i];rdeg[i+1]+=rdeg[i]}
const arc=new Int32Array(A),rarc=new Int32Array(A);const p=deg.slice(),q=rdeg.slice();E.forEach((e,i)=>{if(e.fwd){arc[p[e.u]++]=i*2;rarc[q[e.v]++]=i*2}if(e.bwd){arc[p[e.v]++]=i*2+1;rarc[q[e.u]++]=i*2+1}});
const u=Uint32Array.from(E,e=>e.u),v=Uint32Array.from(E,e=>e.v),tf=Uint16Array.from(F,x=>Math.min(65535,Math.round(x.f*5))),tb=Uint16Array.from(F,x=>Math.min(65535,Math.round(x.b*5))),L=Uint16Array.from(E,e=>Math.min(65535,Math.round(e.L/10)));
const big=F.filter(x=>x.f>13107||x.b>13107).length;
const geo=[],off=new Uint32Array(E.length+1);const put=v=>{let z=v<0?-2*v-1:2*v;while(z>127){geo.push(z&127|128);z=Math.floor(z/128)}geo.push(z)};const cells=new Map();
E.forEach((e,i)=>{const P=[];for(const q of e.ps){const r=q<0,h=r?~q:q;for(let a=G.goff[h],b=G.goff[h+1],k=0;k<b-a;k++){const j=r?b-1-k:a+k;P.push([G.g[2*j],G.g[2*j+1]])}}
 const keep=new Uint8Array(P.length);keep[0]=keep[P.length-1]=1;const st=[[0,P.length-1]];while(st.length){const[a,b]=st.pop();let m=0,k=-1;const[ax,ay]=P[a],[bx,by]=P[b],c=Math.cos(ay/57.3),dx=(bx-ax)*c,dy=by-ay,D=dx*dx+dy*dy;for(let j=a+1;j<b;j++){const x=(P[j][0]-ax)*c,y=P[j][1]-ay,t=D?Math.max(0,Math.min(1,(x*dx+y*dy)/D)):0,d=Math.hypot(x-t*dx,y-t*dy);if(d>m){m=d;k=j}}if(m>5e-4){keep[k]=1;st.push([a,k],[k,b])}}
 let x=0,y=0;for(let j=0;j<P.length;j++)if(keep[j]){const X=Math.round(P[j][0]*2e3),Y=Math.round(P[j][1]*2e3);put(X-x);put(Y-y);x=X;y=Y}off[i+1]=geo.length;
 const seen=new Set();let px,py;for(const[a,b]of P){const add=(a,b)=>{const c=Math.floor((b-24)*20)*1200+Math.floor((a+126)*20);if(!seen.has(c)){seen.add(c);(cells.get(c)??cells.set(c,[]).get(c)).push(i)}};if(px!=null){const n=Math.ceil(Math.max(Math.abs(a-px),Math.abs(b-py))*30);for(let t=1;t<n;t++)add(px+(a-px)*t/n,py+(b-py)*t/n)}add(a,b);px=a;py=b}});
const ck=[...cells.keys()].sort((a,b)=>a-b),cs=new Uint32Array(ck.length+1),ce=[];ck.forEach((k,i)=>{for(const x of cells.get(k))ce.push(x);cs[i+1]=ce.length});
const ref=Uint16Array.from(E,e=>{const c=new Map();for(const q of e.ps){const h=q<0?~q:q;c.set(G.ref[h],(c.get(G.ref[h])??0)+G.l[h])}return[...c].sort((a,b)=>b[1]-a[1])[0][0]});
const parts={deg,rdeg,arc,rarc,u,v,tf,tb,L,ref,off,geo:Uint8Array.from(geo),ck:Uint32Array.from(ck),cs,ce:Uint32Array.from(ce)};const head=JSON.stringify({built:JSON.parse(fs.readFileSync("flat/release.json")).release,N,M:E.length,A,refs:G.meta.refs,parts:Object.entries(parts).map(([k,x])=>[k,x.constructor.name,x.length])});
const hb=Buffer.from(head);const pad=n=>Buffer.alloc((8-n%8)%8);const bufs=[Buffer.from(Uint32Array.of(hb.length,0).buffer),hb,pad(hb.length)];for(const x of Object.values(parts)){bufs.push(Buffer.from(x.buffer,x.byteOffset,x.byteLength),pad(x.byteLength))}
fs.writeFileSync(out,Buffer.concat(bufs));console.log("arcs",A,"longest s",mx,"over",big,"refs",G.meta.refs.length,"MB",(fs.statSync(out).size/1e6).toFixed(1),Object.entries(parts).map(([k,x])=>k+" "+(x.byteLength/1e6).toFixed(1)).join(", "));
