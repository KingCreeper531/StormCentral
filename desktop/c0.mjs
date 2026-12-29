// C: told by the page, then the page is put away: click, cancel, upgrade
import {mkdirSync,writeFileSync} from "node:fs";
import {World,App,desk,seed,ready,alert,wait,say,shut,wins} from "./lib.mjs";
const kind=process.argv[2];const w=await new World().start(),d=await desk("c"+kind);const a=new App(w);mkdirSync(a.data,{recursive:true});writeFileSync(a.data+"/settings.json",JSON.stringify({putAway:false}));await a.start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(3000);w.set(alert("Tornado Warning"));await a.until(()=>d.warned().length,"told by the page",90);say("page told",d.warned().map(n=>[n.id,n.title]));await wait(3000);
await shut();await wait(4000);say("away; notes",d.notes().slice(1).map(n=>[n.do,n.id,n.title,n.replaces]));
if(kind==="click"){d.click(d.warned()[0].id);await wait(6000);say("pages after the click",(await a.pages()).length,"windows to be seen",wins().length)}
if(kind==="cancel"){w.set();await wait(330000);say("after the cancel",d.notes().slice(1).map(n=>[n.do,n.id,n.title,n.replaces]))}
if(kind==="worse"){w.set(alert("Tornado Warning",{id:"2",refs:[{identifier:"urn:oid:2.49.0.1.840.0.1"}],more:{tornadoDamageThreat:["CATASTROPHIC"],tornadoDetection:["OBSERVED"],VTEC:undefined}}));await wait(330000);say("after the emergency",d.notes().slice(1).map(n=>[n.do,n.id,n.title,n.replaces]))}
}catch(e){say("ERR",e.message)}await a.stop();d.stop();process.exit()
