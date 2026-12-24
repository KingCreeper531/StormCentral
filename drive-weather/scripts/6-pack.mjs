import {build} from "./graph.mjs";import fs from "node:fs";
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
const parts={deg,rdeg,arc,rarc,u,v,tf,tb,L,ref,off,geo:Uint8Array.from(geo),ck:Uint32Array.from(ck),cs,ce:Uint32Array.from(ce)};const head=JSON.stringify({N,M:E.length,A,refs:G.meta.refs,parts:Object.entries(parts).map(([k,x])=>[k,x.constructor.name,x.length])});
const hb=Buffer.from(head);const pad=n=>Buffer.alloc((8-n%8)%8);const bufs=[Buffer.from(Uint32Array.of(hb.length,0).buffer),hb,pad(hb.length)];for(const x of Object.values(parts)){bufs.push(Buffer.from(x.buffer,x.byteOffset,x.byteLength),pad(x.byteLength))}
fs.writeFileSync("roads.bin",Buffer.concat(bufs));console.log("arcs",A,"longest s",mx,"over",big,"refs",G.meta.refs.length,"MB",(fs.statSync("roads.bin").size/1e6).toFixed(1),Object.entries(parts).map(([k,x])=>k+" "+(x.byteLength/1e6).toFixed(1)).join(", "));
