// F: warnings issued all the time while the page is put away and brought back
import {World,App,desk,seed,ready,alert,wait,say,shut} from "./lib.mjs";
const w=await new World().start(),d=await desk("f");const a=await new App(w,{after:1500}).start();const made=[];
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(3000);let on=true;let live=[];
const issue=(async()=>{let i=0;while(on){const ph=["TO","SV","FF"][i%3],ev=["Tornado Warning","Severe Thunderstorm Warning","Flash Flood Warning"][i%3];const f=alert(ev,{id:"f"+i,etn:String(1000+i),ph,min:30});f.properties.description="HAZARD...No "+i+".";made.push(i);live=[...live,f].slice(-6);w.set(...live);i++;await wait(9000+Math.random()*9000)}})();
let n=0;const end=Date.now()+420000;while(Date.now()<end){await shut();await wait(1200+Math.random()*9000);await a.again();n++;await wait(1500+Math.random()*9000)}on=false;await issue;await wait(70000);
const seen=d.warned();say("cycles",n,"away",(a.log().match(/put away/g)||[]).length,"issued",made.length);const by={};for(const x of seen){const m=/No (\d+)\./.exec(x.body);if(m)(by[m[1]]??=[]).push([x.silent,x.title.slice(0,12),x.replaces])}
say("in no notification:",made.filter(i=>!by[i]));say("more than once:",JSON.stringify(Object.fromEntries(Object.entries(by).filter(([,v])=>v.length>1))));say("titles",seen.length,[...new Set(seen.map(x=>x.title))]);
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/fail|page has|error/i.test(l)).slice(0,8).join("\n"));await a.stop();d.stop();process.exit()
