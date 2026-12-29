// V: the place follows the computer: the page stays and tells
import {World,App,desk,seed,ready,alert,wait,say,shut} from "./lib.mjs";
const w=await new World().start(),d=await desk("v");const a=await new App(w).start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);
await p.say(`{const s=JSON.parse(localStorage.getItem("stormcentral:v1"));s.state.location.source="gps";localStorage.setItem("stormcentral:v1",JSON.stringify(s));setTimeout(()=>location.reload(),50)}1`);await wait(1500);p=await ready(a);await wait(3000);say("follows",await p.say(`JSON.parse(localStorage.getItem("stormcentral:alerts:watching")).follows`));
await shut();await wait(10000);say("pages",(await a.pages()).length);w.set(alert("Tornado Warning"));await wait(80000);say("told",d.warned().map(n=>n.title),"pages",(await a.pages()).length);
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/rest/.test(l)).slice(-3).join("\n"));await a.stop();d.stop();process.exit()
