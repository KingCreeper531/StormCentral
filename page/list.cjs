// what comes before the map: every request, size, who asked, and the page's marks
const {chromium}=require('playwright');const fs=require('fs');const iso=t=>new Date(t).toISOString();const wait=ms=>new Promise(r=>setTimeout(r,ms));
const src=fs.readFileSync(__dirname+'/page.cjs','utf8');const feature=eval('('+src.match(/const feature=(.*);\nasync/s)[1]+')');
const root=process.env.ROOT||'/home/user/lighter';const C={};
function mods(url){let f=root+'/.next/static/chunks/'+(url.split('/chunks/')[1]||'x').split('?')[0];if(C[url])return C[url];try{f=root+'/.next/static/chunks/'+fs.readFileSync(f,'utf8').match(/sourceMappingURL=(.*?)\s*$/)[1];const m=JSON.parse(fs.readFileSync(f,'utf8'));const secs=m.sections?m.sections.map(s=>s.map):[m];const o=[];for(const s of secs)s.sources.forEach((n,i)=>o.push([n.replace(/^turbopack:\/\/\/\[project\]\//,'').replace(/^turbopack:\/\/\//,''),(s.sourcesContent?.[i]||'').length]));return C[url]=o.sort((a,b)=>b[1]-a[1])}catch{return C[url]=[]}}
async function run(b,port,{line=[400,400],warn=true,phone=true,mode="severe",extra=6000,fresh=false,cpu=1}={}){
 const c=await b.newContext({viewport:phone?{width:390,height:844}:{width:1366,height:850},hasTouch:phone,serviceWorkers:"block"});
 await c.addInitScript(([mode,fresh])=>{if(!fresh)localStorage.setItem("stormcentral:v1",JSON.stringify({state:{mode,location:{lat:36.154,lon:-95.9928,name:"Tulsa, OK",country:"US",source:"search"},placeAsked:true},version:1}));
  const M=window.__marks={};const see=()=>{const now=Math.round(performance.now());const t=document.body?.innerText||"";const q=s=>document.querySelector(s);
   if(!M.words&&/Take cover now|No warnings|no warnings/.test(t))M.words=now;if(!M.page&&q("[data-chrome]"))M.page=now;if(!M.map&&q("canvas.maplibregl-canvas"))M.map=now;
   if(!M.pic){for(const x of document.querySelectorAll("canvas:not(.maplibregl-canvas)")){if(x.width>200&&x.height>200){try{const g=x.getContext("2d");if(g){const d=g.getImageData(0,0,x.width,x.height).data;for(let i=3;i<d.length;i+=4001)if(d[i]){M.pic=now;break}}}catch{}}if(M.pic)break}}};setInterval(see,60)},[mode,fresh]);
 const at=Date.now();
 await c.route("**/*",async r=>{const u=r.request().url();if(u.startsWith(`http://127.0.0.1:${port}/`))return r.fallback();
  if(/api\.weather\.gov\/alerts/.test(u))return r.fulfill({contentType:"application/geo+json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({type:"FeatureCollection",features:warn?[feature(at)]:[],updated:iso(at-3e4)})});return r.abort()});
 const p=await c.newPage();const s=await c.newCDPSession(p);await s.send("Network.enable");await s.send("Network.emulateNetworkConditions",{offline:false,latency:line[1],downloadThroughput:line[0]*125,uploadThroughput:line[0]*125});if(cpu>1)await s.send("Emulation.setCPUThrottlingRate",{rate:cpu});
 const R=new Map();let t0=null;s.on("Network.requestWillBeSent",e=>{t0??=e.timestamp;R.set(e.requestId,{url:e.request.url,ask:e.timestamp-t0,by:e.initiator,pri:e.request.initialPriority})});s.on("Network.loadingFinished",e=>{const r=R.get(e.requestId);if(r){r.end=e.timestamp-t0;r.kb=e.encodedDataLength/1024}});s.on("Network.loadingFailed",e=>{const r=R.get(e.requestId);if(r)r.failed=true});
 await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:"commit",timeout:120000});await p.waitForFunction(()=>window.__marks?.map,null,{timeout:150000,polling:200}).catch(()=>{});await wait(extra);const marks=await p.evaluate(()=>window.__marks);await c.close();return{marks,reqs:[...R.values()]}}
module.exports={chromium,run,mods,wait};
if(require.main===module)(async()=>{const b=await chromium.launch({args:["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"]});
 for(const warn of [true,false]){const {marks,reqs}=await run(b,4701,{warn});console.log("=====",warn?"warning":"none",marks);const M=(marks.map||1e9)/1000;let sum=0;
  for(const r of reqs.filter(r=>r.end&&r.ask<M).sort((a,b)=>a.end-b.end)){const m=mods(r.url);sum+=r.end<M?r.kb:0;const by=r.by.type==="script"?(r.by.stack?.callFrames?.[0]?.functionName||"")+"@"+(r.by.stack?.callFrames?.[0]?.url||"").split("/").pop().slice(0,14):r.by.type;
   console.log(r.end.toFixed(1).padStart(5),r.ask.toFixed(1).padStart(5),r.kb.toFixed(1).padStart(6),r.pri.slice(0,4),r.url.replace(/^http:\/\/[^/]*/,"").replace("/_next/static/chunks/","").slice(0,70),by,"|",m.filter(x=>!/node_modules\/next\/dist\/compiled|\[turbopack\]/.test(x[0])).slice(0,7).map(x=>x[0].replace("node_modules/","nm/").replace("src/components/","c/").replace("src/","")).join(" "),m.length)}
  console.log("sum before the map",Math.round(sum))}
 await b.close()})()
