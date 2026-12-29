// W2: as W, and the page gets the position as well: the place follows the computer, which moves while the page is away (position from a file)
import {writeFileSync} from "node:fs";
process.env.WHERE_FILE=process.cwd()+"/pos-"+process.pid+".json";process.env.STORMCENTRAL_WHERE_AFTER_MS="8000";
const put=(lat,lon)=>writeFileSync(process.env.WHERE_FILE,JSON.stringify({lat,lon}));put(36.154,-95.9928);
const {World,App,desk,seed,ready,alert,wait,say,shut,wins}=await import("./lib.mjs");
const w=await new World().start(),d=await desk("w");const a=await new App(w,{dir:"desktop-where"}).start();
const gps=async p=>{await p.say(`{const s=JSON.parse(localStorage.getItem("stormcentral:v1"));s.state.location.source="gps";localStorage.setItem("stormcentral:v1",JSON.stringify(s));setTimeout(()=>location.reload(),50)}1`)};
const state=p=>p.say(`JSON.stringify([location.search,JSON.parse(localStorage.getItem("stormcentral:v1")).state.location,JSON.parse(localStorage.getItem("stormcentral:alerts:watching"))?.watch?.places.map(x=>[x.id,x.name,x.lat]),JSON.parse(localStorage.getItem("stormcentral:alerts:watching"))?.follows])`);
try{let p=await a.page(90);await wait(4000);await seed(p,{places:[],settings:{watchCurrent:true}});await wait(1500);p=await ready(a);await gps(p);await wait(1500);p=await ready(a);await wait(3000);say("before",await state(p));
await shut();say("windows after closing",wins().length);await a.away().catch(async e=>{say("STUCK windows",wins().length,JSON.stringify(await a.pages()).slice(0,300));throw e});say("away");put(38.84,-97.611);w.set(alert("Tornado Warning",{id:"w1",etn:"0090",lat:38.84,lon:-97.611,office:"NWS Wichita KS"}),alert("Flash Flood Warning",{id:"w2",etn:"0091",ph:"FF"}));let t=Date.now();
await a.until(()=>d.warned().some(n=>/Tornado/.test(n.title)),"told at the new spot",240);say("told at the new spot after s",Math.round((Date.now()-t)/1e3),d.warned().map(n=>n.title));
await wait(75000);say("then",d.warned().map(n=>n.title));await a.again();p=await a.page(30);for(let i=0;i<20;i++){await p.send("Emulation.setGeolocationOverride",{latitude:38.84,longitude:-97.611,accuracy:50}).catch(()=>{});const l=JSON.parse(await p.say(`localStorage.getItem("stormcentral:v1")`)).state.location;if(l.lat>38){say("the page moved after about s",i*.5);break}await wait(500)}await wait(8000);say("open again",await state(p));await wait(75000);say("told in all",d.warned().map(n=>n.title));
await shut();await wait(4500);say("pages",(await a.pages()).length);await wait(80000);say("told in all",d.warned().map(n=>n.title));
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/rest|where|moved|error/i.test(l)).slice(-12).join("\n"));await a.stop();d.stop();process.exit()
