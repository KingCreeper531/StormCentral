// S: a site that is older than the note in the storage: places added meanwhile
import {World,App,desk,seed,ready,alert,wait,say,shut,HOME} from "./lib.mjs";
const w=await new World().start(),d=await desk("s");const a=await new App(w).start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(2000);
await p.send("Page.enable");await p.send("Page.addScriptToEvaluateOnNewDocument",{source:`const own=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k!=="stormcentral:alerts:watching")own.call(this,k,v)}`});
await seed(p,{places:[HOME,{id:"two",name:"Salina, KS",lat:38.84,lon:-97.611,country:"US"}]});await wait(9000);say("note's places",await p.say(`JSON.parse(localStorage.getItem("stormcentral:alerts:watching")).watch.places.map(p=>p.name).join()`),"| settings'",await p.say(`JSON.parse(localStorage.getItem("stormcentral:alerts:v1")).state.places.map(p=>p.name).join()`));
await shut();await wait(6000);say("pages",(await a.pages()).length);w.set(alert("Tornado Warning",{lat:38.84,lon:-97.611,office:"NWS Wichita KS"}));await wait(140000);say("told at the added place:",d.warned().map(n=>n.title));
}catch(e){say("ERR",e.message)}await a.stop();d.stop();process.exit()
