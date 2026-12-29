import {World,App,desk,seed,ready,wait,say,shut,wins} from "./lib.mjs";
const w=await new World().start(),d=await desk("y"+process.argv[2]);const a=await new App(w).start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(3000);say("before",wins().length);await shut();say("after closing",wins().length);await a.away();say("away ok")}catch(e){say("ERR",e.message,"windows",wins().length,(await a.pages()).map(t=>t.url.slice(0,60)));await shut();await a.away().then(()=>say("second closing helped"),()=>say("still not"))}
await a.stop();d.stop();process.exit()
