import { createRequire } from "node:module";
const require=createRequire("WORK/wt/smooth/package.json"); const { chromium }=require("playwright-core");
import fs from "node:fs"; const d="/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/"; const ex=fs.readdirSync(d).find(f=>/^(chrome-)?headless.shell$/i.test(f));
const b=await chromium.launch({executablePath:d+ex,args:["--proxy-server="+process.env.HTTPS_PROXY,"--proxy-bypass-list=127.0.0.1","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});
const p=await b.newPage(); p.on("console",m=>console.log("C",m.type(),m.text().slice(0,300))); p.on("pageerror",e=>console.log("E",String(e).slice(0,400))); p.on("requestfailed",r=>console.log("F",r.url().slice(0,120),r.failure()?.errorText)); p.on("response",r=>console.log(r.status(),r.url().slice(0,110)));
await p.goto("http://127.0.0.1:8790/index.html?s=ours&lat=35.4&lon=-97.5&z=6.4"); await p.waitForTimeout(8000); console.log(await p.evaluate("String(window.m&&m.loaded())+' '+window.done")); await b.close();
