// M: memory (PSS of the app's own processes) after ten times closing and opening, how soon the page is there again
import {World,App,desk,seed,ready,wait,say,shut} from "./lib.mjs";import {readdirSync,readFileSync} from "node:fs";
const w=await new World().start(),d=await desk("m");const a=await new App(w).start();
const mem=()=>{const all=readdirSync("/proc").filter(x=>/^\d+$/.test(x)).map(x=>{try{const s=readFileSync(`/proc/${x}/stat`,"utf8");return{pid:+x,pp:+s.slice(s.lastIndexOf(")")+2).split(" ")[1],cmd:readFileSync(`/proc/${x}/cmdline`,"utf8").replace(/\0/g," "),pss:+(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${x}/smaps_rollup`,"utf8"))?.[1]??0)/1024}}catch{return null}}).filter(Boolean);
 const mine=new Set([a.p.pid]);for(let k=0;k<6;k++)for(const q of all)if(mine.has(q.pp))mine.add(q.pid);const g=all.filter(q=>mine.has(q.pid)&&q.cmd.includes("electron"));return Math.round(g.reduce((s,q)=>s+q.pss,0))+" MB in "+g.length};
try{let p=await a.page(90);await wait(4000);await seed(p);p=await ready(a);await wait(8000);say("open",mem());const back=[];
for(let i=0;i<10;i++){await shut();await a.away();await wait(2500);if(!i||i===4||i===9)say("away",i+1,mem());const t=Date.now();await a.again();p=await a.page(30);await a.until(()=>p.say(`!!document.querySelector("canvas.maplibregl-canvas")`),"map",60);back.push(Date.now()-t);await wait(4000);if(!i||i===9)say("open again",i+1,mem())}
say("ms until the map's canvas is there",back);
}catch(e){say("ERR",e.message)}await a.stop();d.stop();process.exit()
