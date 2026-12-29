import {writeFileSync} from "node:fs";
process.env.WHERE_FILE=process.cwd()+"/pos-"+process.pid+".json";
const put=(lat,lon)=>writeFileSync(process.env.WHERE_FILE,JSON.stringify({lat,lon}));put(36.154,-95.9928);
const {World,App,desk,seed,ready,alert,wait,say,shut,site,wins}=await import("./lib.mjs");
const v=process.argv[2];const w=await new World().start(),d=await desk("bw"+v),s=await site(v==="old"?47971:47972);w.sitePort=s.port;const a=await new App(w,{remote:true,dir:"desktop-moved"+v}).start();
const gps=async p=>{await p.say(`{const s=JSON.parse(localStorage.getItem("stormcentral:v1"));s.state.location.source="gps";localStorage.setItem("stormcentral:v1",JSON.stringify(s));setTimeout(()=>location.reload(),50)}1`)};
try{let p=await a.page(90);await wait(4000);await seed(p,{places:[],settings:{watchCurrent:true}});await wait(1500);p=await ready(a);await gps(p);await wait(1500);p=await ready(a);await wait(3000);
await p.send("Network.enable");await p.send("Network.clearBrowserCache");await p.send("Storage.clearDataForOrigin",{origin:"https://app.storm.test",storageTypes:"service_workers,cache_storage"});await shut();await a.away();say(v,"away");put(38.84,-97.611);w.set(alert("Tornado Warning",{id:"w1",etn:"0090",lat:38.84,lon:-97.611,office:"NWS Wichita KS"}));
const {createServer}=await import("node:http");const f=createServer((q,r)=>{r.writeHead(200,{"content-type":"text/html"});r.end("<h1>Hotel login</h1>")}).listen(0);await wait(300);w.sitePort=f.address().port;say("windows",wins().length);const t=Date.now();await a.again();await a.until(()=>/isn't the app's/.test(a.log()),"not ours",40).catch(async()=>{say("pages",(await a.pages()).map(t=>decodeURIComponent(t.url).slice(0,200)));throw Error(a.log().slice(-1500))});say("page not ours after",(Date.now()-t)/1e3);const t1=Date.now();
await a.until(()=>d.warned().length,"told",280).catch(()=>say("not told in 280 s"));say(v,"TOLD",d.warned().map(n=>n.title),"after",(Date.now()-t1)/1e3,"s");
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/rest|where|moved|error/i.test(l)).slice(-12).join("\n"));await a.stop();s.stop();d.stop();process.exit()
