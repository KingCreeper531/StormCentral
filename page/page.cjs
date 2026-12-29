const {chromium}=require('playwright');
const iso=t=>new Date(t).toISOString();
const feature=(at)=>{const lat=36.154,lon=-95.9928,r=.2,id="urn:oid:2.49.0.1.840.0.x1";return{id,type:"Feature",geometry:{type:"Polygon",coordinates:[[[lon-r,lat-r],[lon+r,lat-r],[lon+r,lat+r],[lon-r,lat+r],[lon-r,lat-r]]]},properties:{id,areaDesc:"Tulsa, OK",event:"Tornado Warning",severity:"Extreme",certainty:"Observed",urgency:"Immediate",status:"Actual",messageType:"Alert",sent:iso(at-6e4),effective:iso(at-6e4),onset:iso(at-6e4),expires:iso(at+2.4e6),ends:iso(at+2.4e6),headline:"Tornado Warning",description:"HAZARD...Test.",instruction:"Take cover now.",senderName:"NWS Tulsa OK",affectedZones:[],references:[],parameters:{VTEC:[`/O.NEW.KTSA.TO.W.0012.${iso(at).slice(2,16).replace(/[-:]/g,"")}Z-${iso(at+2.4e6).slice(2,16).replace(/[-:]/g,"")}Z/`]}}}};
async function visit(browser,port,{line,extras=false,hold,phone=true,secs=25,quietAfter}={}){
 const c=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1280,height:800},serviceWorkers:"block",permissions:["notifications","geolocation"]});
 await c.addInitScript(([ex])=>{const told=[];window.__told=told;const N=function(t,o){told.push([Math.round(performance.now()),t]);this.close=()=>{};this.addEventListener=()=>{}};N.permission="granted";N.requestPermission=async()=>"granted";window.Notification=N;

  if(!localStorage.getItem("seeded")){localStorage.setItem("seeded","1");
  localStorage.setItem("stormcentral:alerts:v1",JSON.stringify({state:{places:[{id:"home",name:"Tulsa, OK",lat:36.154,lon:-95.9928,country:"US"}],rules:ex?[{id:"r1",placeId:"home",metric:"gust",op:"above",value:1,hours:24,enabled:true}]:[],settings:{enabled:true,level:"warnings",watchCurrent:false,...(ex&&{lightning:{enabled:true,radiusKm:40}})}},version:1}));
  localStorage.setItem("stormcentral:v1",JSON.stringify({state:{mode:"daily",location:{lat:36.154,lon:-95.9928,name:"Tulsa, OK",country:"US",source:"search"},placeAsked:true},version:1}))}},[extras]);
 const at=Date.now();let lists=0;
 await c.route("**/*",async r=>{const u=r.request().url();if(u.startsWith(`http://127.0.0.1:${port}/`)){if(/\/api\/lightning/.test(u))return r.fulfill({json:{nearestKm:5}});if(hold&&await hold(u,r))return r.abort();return r.fallback()}
  if(/api\.weather\.gov\/alerts/.test(u)){lists++;return r.fulfill({contentType:"application/geo+json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({type:"FeatureCollection",features:[feature(at)],updated:iso(at-3e4)})})}return r.abort()});
 const p=await c.newPage();const s=await c.newCDPSession(p);await s.send("Network.enable");const js=new Map();let bytes=[];
 s.on("Network.responseReceived",e=>{if(/_next\/static\/.*\.js/.test(e.response.url))js.set(e.requestId,e.response.url)});s.on("Network.loadingFinished",e=>{if(js.has(e.requestId))bytes.push([Date.now()-at,e.encodedDataLength,js.get(e.requestId)])});
 if(line)await s.send("Network.emulateNetworkConditions",{offline:false,latency:line[1],downloadThroughput:line[0]*125,uploadThroughput:line[0]*125});
 const errs=[];p.on("pageerror",e=>errs.push(e.message));const t=Date.now();await p.goto(`http://127.0.0.1:${port}/`,{waitUntil:"commit",timeout:120000});
 await p.waitForFunction(()=>window.__told.some(x=>/Tornado/.test(x[1])),null,{timeout:120000,polling:50}).catch(()=>{});const off=t-at;
 const got=await p.evaluate(()=>window.__told);const first=got.find(x=>/Tornado/.test(x[1]))?.[0];const by=bytes.filter(b=>b[0]-off<=first).reduce((n,b)=>n+b[1],0)/1024;
 return{c,p,s,at,first,by,told:()=>p.evaluate(()=>window.__told),bytes,errs,lists:()=>lists}}
module.exports={chromium,visit};
