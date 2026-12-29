// U: nothing to watch at (no saved place, place shown abroad / notifications off): does the watcher count as stuck?
import {World,App,desk,seed,ready,alert,wait,say,shut} from "./lib.mjs";
const kind=process.argv[2];const w=await new World().start(),d=await desk("u"+kind);const a=await new App(w).start();
try{let p=await a.page(90);await wait(4000);
if(kind==="abroad")await p.say(`localStorage.setItem("stormcentral:v1",JSON.stringify({state:{mode:"severe",location:{lat:48.8566,lon:2.3522,name:"Paris",country:"FR",source:"search"},placeAsked:true},version:1}));localStorage.setItem("stormcentral:alerts:v1",JSON.stringify({state:{places:[],rules:[],settings:{enabled:false,level:"warnings",watchCurrent:false}},version:1}));setTimeout(()=>location.reload(),50),1`);
else await p.say(`localStorage.setItem("stormcentral:v1",JSON.stringify({state:{mode:"severe",location:{lat:51.05,lon:-114.07,name:"Calgary",country:"CA",source:"search"},placeAsked:true},version:1}));localStorage.setItem("stormcentral:alerts:v1",JSON.stringify({state:{places:[],rules:[],settings:{enabled:true,level:"warnings",watchCurrent:false}},version:1}));setTimeout(()=>location.reload(),50),1`);
await wait(8000);await shut();await a.away();say("away");w.asked=[];await wait(330000);say(kind,"pages after 330 s",(await a.pages()).length,"asked",w.asked.length);
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/rest|watch/.test(l)).slice(-5).join("\n"));await a.stop();d.stop();process.exit()
