// X: follows, but nobody can say where it is (this Linux): the page comes back, warnings meanwhile
process.env.STORMCENTRAL_WHERE_AFTER_MS="8000";
const {World,App,desk,seed,ready,alert,wait,say,shut}=await import("./lib.mjs");
const w=await new World().start(),d=await desk("x");const a=await new App(w).start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await p.say(`{const s=JSON.parse(localStorage.getItem("stormcentral:v1"));s.state.location.source="gps";localStorage.setItem("stormcentral:v1",JSON.stringify(s));setTimeout(()=>location.reload(),50)}1`);await wait(1500);p=await ready(a);await wait(3000);
await shut();await a.away();say("away");w.set(alert("Tornado Warning",{id:"x1",etn:"0001"}));await a.until(async()=>(await a.pages()).some(t=>/127\.0\.0\.1/.test(t.url)),"page back",300);say("page back; told",d.warned().map(n=>n.title));
await wait(3000);w.set(alert("Tornado Warning",{id:"x1",etn:"0001"}),alert("Flash Flood Warning",{id:"x2",etn:"0002",ph:"FF"}));await wait(100000);say("told",d.warned().map(n=>n.title),"pages",(await a.pages()).length);
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/rest|where/.test(l)).slice(-9).join("\n"));await a.stop();d.stop();process.exit()
