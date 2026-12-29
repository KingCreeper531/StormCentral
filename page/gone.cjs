// a custom alert on; the file of the checks beside the warnings' is gone after an update
const {chromium}=require("playwright"),fs=require("fs");const lang=process.argv[2]||"en",hid=process.argv[3]==="hidden";
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block",permissions:["notifications"],locale:lang==="es"?"es-US":"en-US"});
let asked=0,loads=0;
await c.addInitScript(()=>{localStorage.setItem("stormcentral:alerts:v1",JSON.stringify({state:{places:[{id:"home",name:"Norman, OK",lat:35.22,lon:-97.44,country:"US"}],rules:[{id:"r",placeId:"home",metric:"gust",op:"above",value:5,hours:24,enabled:true}],settings:{enabled:true,level:"warnings",watchCurrent:false}},version:1}))});
await c.route("**/*",r=>{const u=new URL(r.request().url());
 if(u.hostname!=="127.0.0.1")return u.hostname==="api.weather.gov"&&/alerts/.test(u.pathname)?r.fulfill({status:200,contentType:"application/geo+json",headers:{"access-control-allow-origin":"*",date:new Date().toUTCString()},body:JSON.stringify({type:"FeatureCollection",features:[],updated:new Date().toISOString()})}):r.abort();
 if(u.pathname==="/api/health")return r.fulfill({json:{ok:true,host:"server",version:"b".repeat(40)}});
 if(u.pathname.startsWith("/_next/static/")&&process.env.GONE.split(",").includes(u.pathname.split("/").pop())){asked++;return r.fulfill({status:404,body:""})}
 return r.continue()});
const p=await c.newPage();p.on("load",()=>loads++);const t=Date.now();await p.goto("http://127.0.0.1:4701/");
for(let i=0;i<40;i++){await p.waitForTimeout(10000);const s=await p.evaluate(()=>[...document.querySelectorAll("[role=status]")].map(e=>e.innerText.replace(/\n/g," ")).filter(x=>/version|versión/i.test(x)));if(i%6===0||s.length)console.log(Math.round((Date.now()-t)/1e3)+" s","asked",asked,"loads",loads,s);if(s.length){await p.screenshot({path:"/tmp/bench/gone-"+lang+".png"});break}}
await b.close()})();
