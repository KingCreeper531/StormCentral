import {World,App,desk,seed,ready,wait,say} from "./lib.mjs";import {execSync} from "node:child_process";
const w=await new World().start(),d=await desk("t0");const a=await new App(w).start();
const wins=()=>"";
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);say("windows",wins());await p.close();for(let i=0;i<6;i++){await wait(2000);say("windows",wins(),"hidden:",await p.say("document.hidden+' '+(typeof window.__stormStays)+' '+document.readyState").catch(e=>e.message),d.notes().map(n=>n.title))}
say(a.log().split("\n").slice(-4).join(" / "));say(await p.say("performance.getEntriesByType('resource').length"));
}catch(e){say("ERR",e.message)}await a.stop();d.stop();process.exit()
