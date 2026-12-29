const {chromium}=require("playwright");const S="/tmp/bench/";
(async()=>{const b=await chromium.launch({args:["--enable-unsafe-swiftshader"]});
for(const [name,mode,lat,lon,path] of [["radar","severe",35.22,-97.44,"/"],["alaska","severe",52.0,-176.6,"/"],["pro","professional",41.88,-87.63,"/"],["studio","severe",41.88,-87.63,"/broadcast"]]){
const c=await b.newContext({viewport:{width:1280,height:800},serviceWorkers:"block"});const errs=[];
await c.addInitScript(([mode,lat,lon])=>{localStorage.setItem("stormcentral:v1",JSON.stringify({state:{mode,location:{lat,lon,name:"Here",country:"US",source:"search"},placeAsked:true},version:1}));window.__rej=[];addEventListener("unhandledrejection",e=>__rej.push(String(e.reason)));addEventListener("error",e=>__rej.push(e.message))},[mode,lat,lon]);
const p=await c.newPage();p.on("pageerror",e=>errs.push(e.message));p.on("console",m=>/extensible|read only|frozen|object is not/i.test(m.text())&&errs.push(m.text()));let packs=0;p.on("response",r=>{if(/pack|\.bin/.test(r.url()))packs+=r.ok()});
await p.goto("http://127.0.0.1:4701"+path);await p.waitForTimeout(22000);
const cv=p.locator("canvas.maplibregl-canvas").first();const box=await cv.boundingBox().catch(()=>null);
if(box){const x=box.x+box.width/2,y=box.y+box.height/2;await p.mouse.move(x,y);
for(let i=0;i<14;i++){await p.mouse.wheel(0,400);await p.waitForTimeout(150)}await p.waitForTimeout(5000);await p.screenshot({path:S+"fz-"+name+"-far.png"});
await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+350,y-120,{steps:8});await p.mouse.up();await p.waitForTimeout(3000);
for(const [dx,dy] of [[0,0],[-150,-60],[120,40],[-260,30]]){await p.mouse.click(x+dx,y+dy);await p.waitForTimeout(900)}
await p.keyboard.press("Escape");await p.mouse.move(x,y);await p.mouse.down({button:"right"});await p.mouse.move(x+60,y-160,{steps:6});await p.mouse.up({button:"right"});await p.waitForTimeout(1500);
for(let i=0;i<10;i++){await p.mouse.wheel(0,-400);await p.waitForTimeout(150)}await p.waitForTimeout(6000);await p.screenshot({path:S+"fz-"+name+"-near.png"})}
console.log(name,"map",!!box,"frozen lines",await p.evaluate(()=>globalThis.__frozen??0),"packs/files",packs,"errors",errs,await p.evaluate(()=>__rej));await c.close()}await b.close()})();
