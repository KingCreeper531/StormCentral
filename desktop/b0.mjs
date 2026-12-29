// B: hosted build; the window is opened again while there's no connection, closed, and the connection is back
import {mkdirSync,writeFileSync} from "node:fs";
import {World,App,desk,seed,ready,alert,wait,say,shut,site,wins} from "./lib.mjs";
const w=await new World().start(),d=await desk("b"+process.argv[2]),s=await site(process.argv[2]==="bare"?47971:47972);w.sitePort=s.port;const a=new App(w,{remote:true});mkdirSync(a.data,{recursive:true});writeFileSync(a.data+"/settings.json",JSON.stringify({putAway:false}));await a.start();
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(3000);if(process.argv[2]==="bare"){await p.send("Network.enable");await p.send("Network.clearBrowserCache");await p.send("Storage.clearDataForOrigin",{origin:"https://app.storm.test",storageTypes:"service_workers,cache_storage"})}await shut();say("away");
w.siteUp=false;w.mode="down";await a.again();await wait(9000);say("opened offline:",(await a.pages()).map(t=>decodeURIComponent(t.url).match(/<h1>[^<]*/)?.[0]??t.url.slice(0,40)));
await shut();say("closed; windows",wins().length);await wait(5000);w.siteUp=true;w.mode="ok";say("connection back");w.asked=[];w.set(alert("Tornado Warning"));await wait(150000);say("told in 150 s:",d.warned().map(n=>n.title),"asked for warnings",w.asked.length);say((await a.pages()).map(t=>t.url.slice(0,30)));
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").slice(-9).join("\n").slice(0,1500));await a.stop();s.stop();d.stop();process.exit()
