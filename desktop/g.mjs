// G: trouble at the weather service while away
import {World,App,desk,seed,ready,alert,wait,say,shut} from "./lib.mjs";
const w=await new World().start(),d=await desk("g");const a=await new App(w).start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(3000);await shut();await a.away();await wait(5000);let i=0;
for(const mode of ["down","503","half","hang"]){w.mode=mode;await wait(66000);const n=d.warned().length;w.set(alert("Tornado Warning",{id:"g"+i,etn:String(50+i++),min:3.5}));await wait(20000);const before=d.warned().length-n;w.mode="ok";const t=Date.now();const ok=await a.until(()=>d.warned().length>n,"told",200).catch(()=>0);say(mode,"told while it lasted:",before,"after it's back:",ok?Math.round((Date.now()-t)/1e3)+" s":"NOT in 200 s","pages",(await a.pages()).length);await wait(1000)}
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/rest|broken|page has/i.test(l)).join("\n"));await a.stop();d.stop();process.exit()
