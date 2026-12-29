// Q: how long a cancelled warning's notification stays. away | page
import {World,App,desk,seed,ready,alert,wait,say,shut} from "./lib.mjs";import {writeFileSync,mkdirSync} from "node:fs";
const kind=process.argv[2];const w=await new World().start(),d=await desk("q"+kind);const a=new App(w);mkdirSync(a.data,{recursive:true});if(kind==="page")writeFileSync(a.data+"/settings.json",'{"putAway":false}');await a.start();const got=[];
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(3000);await shut();if(kind!=="page")await a.away();else await wait(4000);
const x=[];for(let i=0;i<2;i++){let n=d.warned().length;w.set(alert("Tornado Warning",{id:"q"+i,etn:"00"+(40+i)}));let t=Date.now();await a.until(()=>d.warned().length>n,"told",200);x.push(Math.round((Date.now()-t)/1e3));await wait(20000+i*15000);n=d.notes().filter(y=>y.do==="close").length;w.set();t=Date.now();await a.until(()=>d.notes().filter(y=>y.do==="close").length>n,"closed",280);got.push(Math.round((Date.now()-t)/1e3));await wait(5000)}
say(kind,"told after s",x,"taken down after s",got);
}catch(e){say("ERR",e.message,got)}await a.stop();d.stop();process.exit()
