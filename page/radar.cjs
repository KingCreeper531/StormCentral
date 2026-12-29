const {chromium}=require('playwright');const fs=require('fs');const iso=t=>new Date(t).toISOString();const wait=ms=>new Promise(r=>setTimeout(r,ms));
const src=fs.readFileSync(__dirname+'/page.cjs','utf8');const feature=eval('('+src.match(/const feature=(.*);\nasync/s)[1]+')');
async function open(b,port,{phone,line,hold,pro}={}){const c=await b.newContext({viewport:phone?{width:390,height:844}:{width:1366,height:850},hasTouch:!!phone,serviceWorkers:"block"});
await c.addInitScript(pro=>{localStorage.setItem("stormcentral:v1",JSON.stringify({state:{mode:"severe",location:{lat:36.154,lon:-95.9928,name:"Tulsa, OK",country:"US",source:"search"},placeAsked:true},version:1}));if(pro)localStorage.setItem("stormcentral:pro:v1",pro)},pro);
const at=Date.now();const marks=[];await c.route("**/*",async r=>{const u=r.request().url();
 if(/\/api\/lightning\/flashes/.test(u))return r.fulfill({json:{generated:iso(Date.now()),minutes:15,flashes:[[-95.8,36.4,60],[-96.3,35.9,120],[-95.5,35.8,30]]}});
 if(/\/api\/storm-reports/.test(u))return r.fulfill({json:{reports:[["hail","HAIL",1.75,"INCH",36.35,-96.35],["wind","TSTM WND GST",62,"MPH",35.95,-95.6],["tornado","TORNADO",null,null,36.0,-96.2]].map(([kind,typeText,magnitude,unit,lat,lon],i)=>({id:"r"+i,time:iso(at-(i+1)*6e5),kind,typeText,magnitude,unit,measured:false,place:"x",county:"Tulsa",state:"OK",source:"Trained Spotter",remark:null,wfo:"TSA",lat,lon})),updated:iso(at)}});
 if(u.startsWith(`http://127.0.0.1:${port}/`)){if(hold&&await hold(u))return r.abort();return r.fallback()}
 if(/api\.weather\.gov\/alerts/.test(u))return r.fulfill({contentType:"application/geo+json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({type:"FeatureCollection",features:[feature(at)],updated:iso(at-3e4)})});return r.abort()});
const p=await c.newPage();const s=await c.newCDPSession(p);await s.send("Network.enable");const js=new Map(),got=[];s.on("Network.responseReceived",e=>{if(/_next\/static\/.*\.js/.test(e.response.url))js.set(e.requestId,e.response.url)});s.on("Network.loadingFinished",e=>js.has(e.requestId)&&got.push([Date.now(),e.encodedDataLength,js.get(e.requestId)]));
if(line)await s.send("Network.emulateNetworkConditions",{offline:false,latency:line[1],downloadThroughput:line[0]*125,uploadThroughput:line[0]*125});
const errs=[];p.on("pageerror",e=>errs.push(e.message));const t=Date.now();await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:"commit",timeout:120000});
await p.waitForSelector("canvas.maplibregl-canvas",{state:"attached",timeout:120000});const map=Date.now()-t;const kb=Math.round(got.filter(g=>g[0]<=t+map).reduce((n,g)=>n+g[1],0)/1024);
return{c,p,map,kb,errs,got,t}}
module.exports={chromium,open,wait};
