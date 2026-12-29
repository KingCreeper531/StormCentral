import {World,App,desk,seed,ready,wait,say,shut,wins} from "./lib.mjs";import {execSync} from "node:child_process";import {readFileSync} from "node:fs";
const w=await new World().start(),d=await desk("t0");const a=await new App(w).start();
let p=await a.page(90);await wait(5000);say("before",await p.say("document.visibilityState"));
say("shut",await shut());await wait(3000);say("list",(await a.pages()).map(t=>t.url.slice(0,40)));
for(const f of ["wchan","syscall","stat"])try{say(f,readFileSync(`/proc/${a.p.pid}/${f}`,"utf8").slice(0,120))}catch(e){say(f,e.message)}
say("say",await Promise.race([p.say("1+1"),wait(4000).then(()=>"no")]));say(d.notes());say("wins",wins());await wait(6000);say("vis",await p.say("document.visibilityState+performance.now()"));say(a.log().slice(-300));say(a.log().slice(-200));say(a.said.slice(-300));
await a.stop();d.stop();process.exit()
