// E: how soon at a saved place that isn't the one shown. away | page
import {World,App,desk,seed,ready,alert,wait,say,shut,HOME} from "./lib.mjs";import {writeFileSync,mkdirSync} from "node:fs";
const kind=process.argv[2];const w=await new World().start(),d=await desk("e"+kind);const a=new App(w);mkdirSync(a.data,{recursive:true});if(kind==="page")writeFileSync(a.data+"/settings.json",'{"putAway":false}');await a.start();
const places=[HOME,{id:"two",name:"Salina, KS",lat:38.84,lon:-97.611,country:"US"}];const got=[];
try{let p=await a.page(90);await wait(4000);await seed(p,{places});p=await ready(a);await wait(3000);await shut();if(kind!=="page")await a.away();else await wait(4000);
for(let i=0;i<(+process.argv[3]||5);i++){await wait(7000+i*21000%37000);const n=d.warned().length;w.set(alert("Tornado Warning",{id:"e"+i,etn:"00"+(20+i),lat:38.84,lon:-97.611,min:2.6,office:"NWS Wichita KS"}));const t=Date.now();await a.until(()=>d.warned().length>n,"told",200);got.push(Math.round((Date.now()-t)/1e3))}
say(kind,"seconds until told at the other saved place:",got);
}catch(e){say("ERR",e.message,got)}await a.stop();d.stop();process.exit()
