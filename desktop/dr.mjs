// DR: a drive: six towns, a warning active in each the whole time; window opened and closed on the way; back at the first at the end. away | page
import {writeFileSync,mkdirSync} from "node:fs";
const kind=process.argv[2];process.env.WHERE_FILE=process.cwd()+"/pos-"+process.pid+".json";process.env.STORMCENTRAL_WHERE_AFTER_MS="2000";process.env.WHERE_EVERY="15000";
const T=[["Tulsa",36.154,-95.9928],["Stillwater",36.1156,-97.0584],["Enid",36.3956,-97.8784],["Wichita",37.6872,-97.3301],["Salina",38.8403,-97.6114],["Hays",38.8792,-99.3268]];
let pos=[36.154,-95.9928];const file=()=>writeFileSync(process.env.WHERE_FILE,JSON.stringify({lat:pos[0],lon:pos[1]}));file();
const {World,App,desk,seed,ready,alert,wait,say,shut,wins}=await import("./lib.mjs");
const w=await new World().start(),d=await desk("dr"+kind);const a=new App(w,{dir:"desktop-where"});mkdirSync(a.data,{recursive:true});if(kind==="page")writeFileSync(a.data+"/settings.json",'{"putAway":false}');await a.start();let p;
const over=()=>p.send("Emulation.setGeolocationOverride",{latitude:pos[0],longitude:pos[1],accuracy:50}).catch(()=>{});const loc=()=>p.say(`(l=>l.name+" "+l.lat+" "+l.source)(JSON.parse(localStorage.getItem("stormcentral:v1")).state.location)`);const close=async()=>{for(let i=0;i<5&&wins().length;i++)await shut()};
const told=()=>d.notes().filter((n,i,l)=>n.do==="show"&&/Warning/.test(n.title)&&!l.some(x=>x.do==="close"&&Math.abs(x.at-n.at)<.1)).map(n=>n.title.replace(" Warning",""));
try{p=await a.page(90);await wait(4000);await seed(p,{places:[],settings:{watchCurrent:true}});await wait(1500);p=await ready(a);await p.say(`{const s=JSON.parse(localStorage.getItem("stormcentral:v1"));s.state.location.source="gps";localStorage.setItem("stormcentral:v1",JSON.stringify(s));setTimeout(()=>location.reload(),50)}1`);await wait(1500);p=await ready(a);await over();await wait(3000);
await close();if(kind!=="page")await a.away();w.set(...T.map(([n,la,lo],i)=>alert("Tornado Warning",{id:"d"+i,etn:"010"+i,lat:la,lon:lo,min:60,r:.1})));
await wait(66000);say("Tulsa",told());
for(const i of [1,2,3,4,5,0]){pos=T[i].slice(1);file();if(kind==="page")await over();await wait(30000);
 if(i===2||i===4){await a.again();p=await a.page(30);if(kind!=="page")say("opened at",await loc());if(i===4||kind==="page")await over();await wait(9000);say("then at",await loc());await close();if(kind!=="page")await a.away()}
 await wait(36000);say(T[i][0],told())}
}catch(e){say("ERR",e.message)}console.log(a.log().split("\n").filter(l=>/rest: (?!the page is put)|fail/.test(l)).slice(-4).join("\n"));await a.stop();d.stop();process.exit()
