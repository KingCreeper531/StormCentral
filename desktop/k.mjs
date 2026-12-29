// K: started anew after an end while away. how = kill | quit ; pause = seconds between seeding and closing
import {World,App,desk,seed,ready,alert,wait,say,shut} from "./lib.mjs";
const [,,how,pause]=process.argv;const w=await new World().start(),d=await desk("k"+how+pause);let a=await new App(w).start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(+pause*1000);await shut();await a.away();await wait(3000);
if(how==="kill")a.p.kill("SIGKILL");else a.p.kill("SIGTERM");await wait(2500);const b=new App(w,{home:a.home,after:how==="kill"&&+pause===3?20000:3000});await b.start("--hidden");a=b;p=await b.page(30);await wait(1500);
say(how,pause,"places",await p.say(`(JSON.parse(localStorage.getItem("stormcentral:alerts:v1")||"{}").state?.places||[]).map(p=>p.name).join()`),"| note",await p.say(`localStorage.getItem("stormcentral:alerts:watching")?.slice(0,200)`));
w.set(alert("Tornado Warning"));const t=Date.now();await b.until(()=>d.warned().length,"told",150).catch(()=>0);say("told",d.warned().length,"after",Math.round((Date.now()-t)/1e3));
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").slice(-6).join("\n"));await a.stop();d.stop();process.exit()
