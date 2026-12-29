// D: told by the watcher, then the window is opened from the tray: click, cancel
import {mkdirSync,writeFileSync} from "node:fs";
import {World,App,desk,seed,ready,alert,wait,say,shut} from "./lib.mjs";
const kind=process.argv[2];const w=await new World().start(),d=await desk("d"+kind);const a=new App(w);mkdirSync(a.data,{recursive:true});writeFileSync(a.data+"/settings.json",JSON.stringify({putAway:false}));await a.start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(3000);await shut();w.set(alert("Tornado Warning"));await a.until(()=>d.warned().length,"told by the watcher",90);say("watcher told",d.warned().map(n=>[n.id,n.title]));
await a.again();p=await a.page(30);await wait(8000);say("open again",d.notes().slice(1).map(n=>[n.do,n.id,n.title]));
if(kind==="cancel"){w.set();await wait(330000);say("after the cancel",d.notes().slice(1).map(n=>[n.do,n.id,n.title]))}
if(kind==="worse"){w.set(alert("Tornado Warning",{id:"2",refs:[{identifier:"urn:oid:2.49.0.1.840.0.1"}],more:{tornadoDamageThreat:["CATASTROPHIC"],tornadoDetection:["OBSERVED"],VTEC:undefined}}));await wait(330000);say("after the emergency",d.notes().slice(1).map(n=>[n.do,n.id,n.title,n.replaces]))}
if(kind==="reput"){await shut();await wait(8000);say("away again",(await a.pages()).length);await wait(130000);say("told twice?",d.warned().map(n=>n.title));w.set();await wait(330000);say("after the cancel",d.notes().slice(1).map(n=>[n.do,n.id,n.title]))}
}catch(e){say("ERR",e.message)}await a.stop();d.stop();process.exit()
