const {chromium,visit}=require('./page.cjs');const wait=ms=>new Promise(r=>setTimeout(r,ms));const fs=require('fs'),path=require('path');
const dir='/home/user/lighter/.next/static/chunks';const text=u=>{try{return fs.readFileSync(path.join(dir,u.split('/chunks/')[1].split('?')[0]),'utf8')}catch{return''}};
const isMore=u=>/_next\/static\/chunks\/.*\.js/.test(u)&&/rain-notified/.test(text(u))&&/fired-rules/.test(text(u))&&!/seen-alert-spots/.test(text(u));
const all=fs.readdirSync(dir).filter(f=>f.endsWith('.js'));
const mine=u=>{const t=text(u);return /rain-checked/.test(t)&&!/"rain-checked","storms-seen"/.test(t)};
(async()=>{const b=await chromium.launch();
{const v=await visit(b,4701,{extras:true});await wait(8000);console.log("extras on: told",JSON.stringify(await v.told()));for(const x of v.bytes)if(mine(x[2]))console.log("their file came ms",x[0],"KB",(x[1]/1024).toFixed(1));await v.c.close()}
{let block=true;const v=await visit(b,4701,{extras:true,hold:async u=>block&&mine(u)});await wait(5000);console.log("their file refused: told",JSON.stringify(await v.told()));const t=Date.now();block=false;for(let i=0;i<60;i++){if((await v.told()).length>1)break;await wait(1000)}console.log("let through, after s",Math.round((Date.now()-t)/1e3),JSON.stringify(await v.told()),v.errs);await v.c.close()}
{const v=await visit(b,4701,{});await wait(15000);console.log("none on: told",JSON.stringify(await v.told()),"their file ms",v.bytes.filter(x=>mine(x[2])).map(x=>x[0]));
 // no net from here; a second warning on return
 await v.c.close()}
await b.close()})()
