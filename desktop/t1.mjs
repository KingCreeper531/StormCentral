import {World,App,desk,seed,ready,alert,wait,say,shut,wins,MIN} from "./lib.mjs";
const w=await new World().start(),d=await desk("t1");const a=await new App(w).start();
try{let p=await a.page(90);say("page",p.url);await wait(4000);await seed(p);p=await ready(a);say("note there; mem",a.mem());await wait(3000);say("perm",await p.say("Notification.permission"));
say("shut",await shut());await a.away();say("away; mem",a.mem());await wait(3000);say("mem",a.mem());
w.set(alert("Tornado Warning"));const t=Date.now();await a.until(()=>d.warned().length,"told",100);say("told after",(Date.now()-t)/1e3,d.warned());
const t2=Date.now();d.click(d.warned()[0].id);p=await a.page(60);say("page after click",(Date.now()-t2)/1e3,p.url);await wait(20000);say("notes",d.notes().map(n=>[n.do,n.id,n.title]));say(a.mem());
}catch(e){say("ERR",e.message);console.log(a.said.slice(-1500))}console.log(a.log());await a.stop();d.stop();process.exit()
