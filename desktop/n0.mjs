// N: changes while away, watcher alone: a second place, emergency, new words, cancelled, quiet hours
import {mkdirSync,writeFileSync} from "node:fs";
import {World,App,desk,seed,ready,alert,wait,say,shut,HOME} from "./lib.mjs";
const w=await new World().start(),d=await desk("n");const a=new App(w);mkdirSync(a.data,{recursive:true});writeFileSync(a.data+"/settings.json",JSON.stringify({putAway:false}));await a.start();const look=l=>say(l,JSON.stringify(d.notes().map(n=>[n.do,n.id,n.title,n.replaces,(n.body||"").slice(0,60)])));
try{let p=await a.page(90);await wait(4000);await seed(p,{places:[HOME,{id:"two",name:"Salina, KS",lat:38.84,lon:-97.611,country:"US"}]});p=await ready(a);await wait(3000);await shut();await wait(3000);
const s=alert("Tornado Warning",{id:"s1",etn:"0077",lat:38.84,lon:-97.611,office:"NWS Wichita KS"}),t=alert("Tornado Warning",{id:"n1",etn:"0078"}),f=alert("Flash Flood Warning",{id:"n2",etn:"0079",ph:"FF"});
w.set(s,t,f);await wait(140000);look("three warnings at two places");
const e=alert("Tornado Warning",{id:"n3",etn:"0078",refs:[{identifier:t.properties.id??t.id}],more:{tornadoDamageThreat:["CATASTROPHIC"],tornadoDetection:["OBSERVED"],VTEC:undefined}});
w.set(s,e,f);await wait(75000);look("emergency");
w.set(e);await wait(140000);look("two cancelled");w.set();await wait(75000);look("all gone");
}catch(e){say("ERR",e.message)}await a.stop();d.stop();process.exit()
