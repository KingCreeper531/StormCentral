import { createRequire } from "node:module"; import fs from "node:fs";
const require=createRequire("WORK/wt/smooth/package.json"); const { chromium }=require("playwright-core");
const out="WORK/detail/shots/";
const ex=fs.readdirSync("/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64").find(f=>/^(chrome-)?headless.shell$/i.test(f));
const b=await chromium.launch({executablePath:"/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/"+ex,args:["--proxy-server="+process.env.HTTPS_PROXY,"--proxy-bypass-list=127.0.0.1","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});
const V=[["region",35.4,-97.5,6.4],["metro",35.4,-97.5,9.6],["town",35.337,-97.487,13.2],["street",35.3335,-97.4925,16.6],["mayfield",36.741,-88.637,15.2],["mayfield-close",36.7418,-88.6345,17]];
const only=process.argv[2]?.split(",");
for(const [n,lat,lon,z] of V){ if(only&&!only.includes(n)) continue; for(const s of ["carto","ours"]){
  const p=await b.newPage({viewport:{width:900,height:640},deviceScaleFactor:1}); let bytes=0,nq=0,err=[];
  p.on("console",m=>{if(/ERR|rror/.test(m.text()))err.push(m.text().slice(0,160))}); p.on("pageerror",e=>err.push(String(e).slice(0,200)));
  p.on("requestfinished",async r=>{ if(/\.mvt|\.pbf|sprite|woff2|glyph/.test(r.url())){ try{const z=await r.sizes(); bytes+=z.responseBodySize; nq++}catch{} } });
  await p.goto(`http://127.0.0.1:8790/index.html?s=${s}&lat=${lat}&lon=${lon}&z=${z}`); 
  await p.waitForFunction("window.done",{timeout:60000}).catch(()=>err.push("no idle")); const ms=await p.evaluate("Math.round(window.done||-1)");
  await p.screenshot({path:`${out}base-${n}-${s}.png`}); console.log(n,s,"idle",ms,"ms",nq,"files",Math.round(bytes/1000),"kB",[...new Set(err)].slice(0,3).join(" | ")); await p.close(); }}
await b.close();
