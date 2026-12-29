// A: starts hidden at login, though "keep running in the tray" is off
import {World,App,desk,seed,ready,alert,wait,say,shut} from "./lib.mjs";import {writeFileSync,readFileSync} from "node:fs";
const w=await new World().start(),d=await desk("a");let a=await new App(w,{after:+process.argv[2]||3000}).start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await p.say(`window.stormcentralDesktop.setSettings({closeToTray:false})`);await wait(6000);await a.stop();say("settings",readFileSync(a.data+"/settings.json","utf8").replace(/\s+/g," "));
{const f=a.data+"/settings.json",j=JSON.parse(readFileSync(f,"utf8"));j.putAway=false;writeFileSync(f,JSON.stringify(j))}const b=await new App(w,{home:a.home,after:+process.argv[2]||3000}).start("--hidden");writeFileSync(b.data+"/x","");await b.page(60);say("started hidden");for(let i=0;i<20&&b.ended===null;i++)await wait(1000);say("ended:",b.ended);w.set(alert("Tornado Warning"));await wait(75000);say("told",d.warned().map(n=>n.title),"ended",b.ended);console.log(b.log().split("\n").slice(-9).join("\n"));await b.stop();
}catch(e){say("ERR",e.message)}d.stop();process.exit()
