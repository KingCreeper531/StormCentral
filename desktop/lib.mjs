import {spawn,spawnSync} from "node:child_process";import https from "node:https";import http from "node:http";import {readFileSync,existsSync,writeFileSync,appendFileSync,mkdtempSync,cpSync,rmSync,readdirSync,mkdirSync} from "node:fs";import path from "node:path";
export const S="/tmp/bench/aw",R="/home/user/away";
export const wait=ms=>new Promise(r=>setTimeout(r,ms));export const MIN=6e4;
const iso=t=>new Date(t).toISOString();
export function alert(event,{id="1",at=Date.now(),lat=36.154,lon=-95.9928,etn="0012",ph="TO",min=40,more={},office="NWS Tulsa OK",r=.2,refs=[]}={}){const i=`urn:oid:2.49.0.1.840.0.${id}`;return{id:i,type:"Feature",geometry:{type:"Polygon",coordinates:[[[lon-r,lat-r],[lon+r,lat-r],[lon+r,lat+r],[lon-r,lat+r],[lon-r,lat-r]]]},properties:{id:i,areaDesc:"Tulsa, OK",event,severity:"Extreme",certainty:"Observed",urgency:"Immediate",status:"Actual",messageType:"Alert",sent:iso(at-5e3),effective:iso(at-5e3),onset:iso(at-5e3),expires:iso(at+min*MIN),ends:iso(at+min*MIN),headline:event,description:"HAZARD...Test.",instruction:"Take cover now.",senderName:office,affectedZones:[],references:refs,parameters:{VTEC:[`/O.NEW.KTSA.${ph}.W.${etn}.${iso(at).slice(2,16).replace(/[-:]/g,"")}Z-${iso(at+min*MIN).slice(2,16).replace(/[-:]/g,"")}Z/`],...more}}}}
export class World{
 features=[];mode="ok";siteUp=true;asked=[];get changed(){return Math.max(this.changedX??0,Math.floor(Date.now()/30000)*30000-1000)}sitePort=0;
 set(...f){this.features=f;this.changedX=Date.now()-1000}
 async start(){this.srv=https.createServer({key:readFileSync(S+"/ca/s.key"),cert:readFileSync(S+"/ca/s.crt")},(q,a)=>this.on(q,a)).listen(0,"127.0.0.1");await new Promise(r=>this.srv.once("listening",r));this.port=this.srv.address().port;return this}
 on(q,a){const h=(q.headers.host||"").split(":")[0];
  if(h==="app.storm.test"){if(!this.siteUp)return q.socket.destroy();const u=http.request({host:"127.0.0.1",port:this.sitePort,path:q.url,method:q.method,headers:{...q.headers,host:"app.storm.test"}},r=>{a.writeHead(r.statusCode,r.headers);r.pipe(a)});u.on("error",()=>q.socket.destroy());q.pipe(u);return}
  if(h!=="api.weather.gov"){return q.socket.destroy()}
  const from=/Electron/.test(q.headers["user-agent"]||"")&&q.headers["sec-fetch-mode"]==="cors"&&q.headers.origin?"page":"app";this.asked.push({at:Date.now(),url:q.url,from,ua:q.headers["user-agent"],origin:q.headers.origin});
  const cors={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-expose-headers":"*"};if(q.method==="OPTIONS"){a.writeHead(204,cors);return a.end()}
  if(this.mode==="down")return q.socket.destroy();if(this.mode==="hang")return;if(this.mode==="503"){a.writeHead(503,cors);return a.end("{}")}
  const m=/point=(-?[\d.]+)(?:,|%2C)(-?[\d.]+)/.exec(q.url);const inBox=f=>{const c=f.geometry.coordinates[0];return m?(+m[1]>=c[0][1]&&+m[1]<=c[2][1]&&+m[2]>=c[0][0]&&+m[2]<=c[2][0]):true};
  const body=JSON.stringify({type:"FeatureCollection",features:this.features.filter(inBox).filter(f=>Date.parse(f.properties.ends)>Date.now()),title:"x",updated:iso(this.changed)});
  a.writeHead(200,{...cors,"content-type":"application/geo+json",date:new Date().toUTCString(),"cache-control":"public, max-age=5"});
  if(this.mode==="half"){a.write(body.slice(0,body.length>>1));return setTimeout(()=>q.socket.destroy(),500)}a.end(body)}
}
export async function site(port=47999){const c=spawn(process.execPath,["server.js"],{cwd:R+"/build/desktop/server",env:{PATH:process.env.PATH,HOME:"/root",NODE_ENV:"production",ON_DEMAND:"1",HOSTNAME:"127.0.0.1",PORT:String(port),DATABASE_URL:"file:"+S+"/site.db",SESSION_COOKIE_SECURE:"false",ALLOWED_HOST:"app.storm.test"},stdio:"ignore"});for(let i=0;i<100;i++){try{await fetch(`http://127.0.0.1:${port}/api/auth/me`);break}catch{await wait(200)}}return{port,stop:()=>c.kill()}}
export const HOME={id:"home",name:"Tulsa, OK",lat:36.154,lon:-95.9928,country:"US"};
let PORT=9400+(process.pid%300)*40;
export class App{
 constructor(w,{remote=false,after=3000,dir,home}={}){this.w=w;this.remote=remote;this.after=after;this.dir=dir??(remote?"desktop-remote":"desktop");if(home)this.home=home;else{this.home=mkdtempSync(S+"/h-");cpSync(S+"/home",this.home,{recursive:true})}this.data=this.home+"/.config/StormCentral"}
 args(){const g=++PORT;this.dbg??=g;return ["--no-sandbox","--remote-debugging-port="+this.dbg,`--host-resolver-rules=MAP api.weather.gov 127.0.0.1:${this.w.port},MAP app.storm.test 127.0.0.1:${this.w.port},MAP * ~NOTFOUND,EXCLUDE 127.0.0.1`,"--no-proxy-server",R+"/"+this.dir]}
 env(){const e={...process.env,HOME:this.home,XDG_CONFIG_HOME:this.home+"/.config",STORMCENTRAL_REST_AFTER_MS:String(this.after)};for(const k of Object.keys(e))if(/_proxy$/i.test(k))delete e[k];return e}
 async start(...more){this.p=spawn(R+"/node_modules/electron/dist/electron",[...this.args(),...more],{env:this.env(),stdio:["ignore","pipe","pipe"]});this.said="";this.p.stdout.on("data",d=>this.said+=d);this.p.stderr.on("data",d=>this.said+=d);this.ended=null;this.p.on("exit",(c,s)=>this.ended=c??s);return this}
 again(...more){const a=this.args();a[1]="--x";const p=spawn(R+"/node_modules/electron/dist/electron",[...a,...more],{env:this.env(),stdio:"ignore"});return new Promise(r=>p.on("exit",r))}
 log(){const f=this.data+"/logs/main.log";return existsSync(f)?readFileSync(f,"utf8"):""}
 async pages(){try{return (await(await fetch(`http://127.0.0.1:${this.dbg}/json/list`,{signal:AbortSignal.timeout(3000)})).json()).filter(t=>t.type==="page")}catch{return[]}}
 async page(sec=60,re=/^https?:/){for(const e=Date.now()+sec*1e3;Date.now()<e;await wait(100)){const t=(await this.pages()).find(t=>re.test(t.url));if(t)return new Page(t)}throw new Error("no page")}
 async until(f,what,sec=60){for(const e=Date.now()+sec*1e3;Date.now()<e;await wait(100)){const g=await f();if(g)return g}throw new Error("waited "+sec+" s: "+what)}
 away=()=>this.until(async()=>(await this.pages()).length===0&&/put away/.test(this.log()),"put away");
 mem(){let n=0;const all=readdirSync("/proc").filter(d=>/^\d+$/.test(d));const par={};for(const d of all)try{par[d]=/PPid:\s*(\d+)/.exec(readFileSync(`/proc/${d}/status`,"utf8"))[1]}catch{}const mine=new Set([String(this.p.pid)]);for(let k=0;k<6;k++)for(const d of all)if(mine.has(par[d]))mine.add(d);let c=0;for(const d of mine)try{n+=+/Pss:\s+(\d+)/.exec(readFileSync(`/proc/${d}/smaps_rollup`,"utf8"))[1];c++}catch{}return `${Math.round(n/1024)} MB in ${c}`}
 async stop(){this.p.kill("SIGTERM");for(let i=0;i<50&&this.ended===null;i++)await wait(100);if(this.ended===null)this.p.kill("SIGKILL")}
}
class Page{constructor(t){this.t=t;this.url=t.url}
 async open(){if(this.ws)return;this.ws=new WebSocket(this.t.webSocketDebuggerUrl);await new Promise((o,n)=>{this.ws.onopen=o;this.ws.onerror=n});this.id=0;this.m=new Map();this.ws.onmessage=e=>{const m=JSON.parse(e.data);this.m.get(m.id)?.(m)}}
 async send(method,params={}){await this.open();return new Promise((o,n)=>{this.m.set(++this.id,m=>o(m.result));setTimeout(()=>n(new Error("no answer "+method)),20000).unref();this.ws.send(JSON.stringify({id:this.id,method,params}))})}
 async say(x){const r=await this.send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value}
}
export const wins=()=>spawnSync("xdotool",["search","--onlyvisible","--name","Storm Central"],{timeout:4000,encoding:"utf8"}).stdout.trim().split("\n").filter(Boolean);
/** The X of the window. */
export async function shut(){const all=wins();for(const x of all)spawnSync("xdotool",["windowactivate","--sync",x,"key","--clearmodifiers","alt+F4"],{timeout:4000});await wait(600);return all.length}
export async function desk(name){mkdirSync(S+"/log",{recursive:true});const L=`${S}/log/${name}-${process.pid}.notes`,C=`${S}/log/${name}-${process.pid}.cmd`;writeFileSync(L,"");writeFileSync(C,"");const a=spawn("/usr/bin/python3.12",[R+"/scripts/fake-tray.py",S+"/log/tray"],{stdio:"ignore"}),b=spawn("/usr/bin/python3.12",[S+"/notifier.py",L,C],{stdio:"inherit"});const o=spawn("openbox",[],{stdio:"ignore"});await wait(1500);return{tray:a,notes:()=>readFileSync(L,"utf8").split("\n").filter(Boolean).map(JSON.parse),warned(){return this.notes().filter(n=>n.do==="show"&&!/still running/.test(n.title))},click:i=>appendFileSync(C,`click ${i}\n`),dismiss:i=>appendFileSync(C,`dismiss ${i}\n`),stop(){a.kill();b.kill();o.kill()}}}
export const seed=(page,{places=[HOME],settings={},rules=[]}={})=>page.say(`localStorage.setItem("stormcentral:alerts:v1",${JSON.stringify(JSON.stringify({state:{places,rules,settings:{enabled:true,level:"warnings",watchCurrent:false,...settings}},version:1}))});localStorage.setItem("stormcentral:v1",${JSON.stringify(JSON.stringify({state:{mode:"severe",location:{lat:36.154,lon:-95.9928,name:"Tulsa, OK",country:"US",source:"search"},placeAsked:true},version:1}))});setTimeout(()=>location.reload(),50),1`);
export const ready=async(app,p)=>{await wait(1500);const q=await app.page();await app.until(()=>q.say(`!!localStorage.getItem("stormcentral:alerts:watching")&&JSON.parse(localStorage.getItem("stormcentral:alerts:watching")).watch?.places?.length>0`).catch(()=>false),"note",40);return q};
export const t0=Date.now();export const say=(...a)=>console.log(((Date.now()-t0)/1e3).toFixed(1).padStart(6),...a);
