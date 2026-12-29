// Z: the computer moved Tulsa -> Salina while in the tray; THEN a warning at Tulsa; window opened. away | page (putAway off)
import {writeFileSync,mkdirSync} from "node:fs";
const kind=process.argv[2];process.env.WHERE_FILE=process.cwd()+"/pos-"+process.pid+".json";process.env.STORMCENTRAL_WHERE_AFTER_MS="8000";
writeFileSync(process.env.WHERE_FILE,JSON.stringify({lat:38.84,lon:-97.611}));
const {World,App,desk,seed,ready,alert,wait,say,shut,wins}=await import("./lib.mjs");
const w=await new World().start(),d=await desk("z"+kind);const a=new App(w,{dir:"desktop-where"});mkdirSync(a.data,{recursive:true});if(kind==="page")writeFileSync(a.data+"/settings.json",'{"putAway":false}');await a.start();
const loc=p=>p.say(`(l=>l.name+" "+l.lat+" "+l.source)(JSON.parse(localStorage.getItem("stormcentral:v1")).state.location)`);const over=p=>p.send("Emulation.setGeolocationOverride",{latitude:38.84,longitude:-97.611,accuracy:50});
try{let p=await a.page(90);await wait(4000);await seed(p,{places:[],settings:{watchCurrent:true}});await wait(1500);p=await ready(a);await p.say(`{const s=JSON.parse(localStorage.getItem("stormcentral:v1"));s.state.location.source="gps";localStorage.setItem("stormcentral:v1",JSON.stringify(s));setTimeout(()=>location.reload(),50)}1`);await wait(1500);p=await ready(a);await wait(3000);
for(let i=0;i<4&&wins().length;i++)await shut();if(kind==="page")await over(p);else await a.away();
await wait(40000);if(kind==="page")say("page in the tray is at",await loc(p));w.set(alert("Flash Flood Warning",{id:"z2",etn:"0091",ph:"FF"}));await wait(130000);say("in the tray told",d.warned().map(n=>n.title));
await a.again();p=await a.page(30);if(kind!=="page"){say("opened at",await loc(p));await wait(+process.argv[3]||3000);await over(p)}await wait(8000);say("then at",await loc(p));await wait(75000);say("told in all",d.warned().map(n=>[n.title,n.body.slice(0,60)]));
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/rest|moved/.test(l)).slice(-4).join("\n"));await a.stop();d.stop();process.exit()
