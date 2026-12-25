import {createRequire} from 'module';import http from 'http';import fs from 'fs';import {execFile} from 'child_process';import crypto from 'crypto';
const pw=createRequire('/')('playwright');const D=new URL('.',import.meta.url).pathname;
const get=u=>new Promise(r=>{const f=D+'cache/'+crypto.createHash('md5').update(u).digest('hex');if(fs.existsSync(f))return r(fs.readFileSync(f));execFile('curl',['-sf','--compressed','--retry','2','-m','40','-o',f+'.p'+process.pid,u],()=>{try{fs.renameSync(f+'.p'+process.pid,f);r(fs.readFileSync(f))}catch{r(null)}})});
const T='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';let log=[];const miss=new Set();
const demTile=async(v,k)=>{if(v==='own'){const f=`${D}tiles/own/${k}.png`;if(fs.existsSync(f))return fs.readFileSync(f);miss.add(k)}for(const w of v==='lidar'?['lidar','new10']:v==='new10'?['new10']:[]){const f=`${D}tiles/${w}/${k}.png`;if(fs.existsSync(f))return fs.readFileSync(f)}return +k.split('/')[0]<=15?get(T+k+'.png'):null};
const types={mjs:'text/javascript',css:'text/css',html:'text/html',png:'image/png',json:'application/json'};
http.createServer(async(q,r)=>{const u=new URL(q.url,'http://x');const p=u.pathname;let b;
 if(p.startsWith('/dem/')){const [,,v,z,x,y]=p.split('/');const k=`${z}/${x}/${y.slice(0,-4)}`;b=await demTile(v,k);if(b)log.push([v,k,b.length])}
 else if(p.startsWith('/c/'))b=await get('https://'+p.slice(3)+u.search);else b=fs.existsSync(D+p.slice(1))&&p!=='/'?fs.readFileSync(D+p.slice(1)):null;
 if(!b){console.log("  404",p);return r.writeHead(404).end()}r.writeHead(200,{'content-type':types[p.split('.').pop()]??'application/octet-stream','access-control-allow-origin':'*'}).end(b)}).listen(4600);
const A=JSON.parse(fs.readFileSync(D+'areas.json'));const views=JSON.parse(process.argv[2]??fs.readFileSync(D+"views.json"));const V={today:['today',12],free:['free',14],free13:['free',13],free15:['free',15],new10:['new10',14],lidar:['lidar',16],lidar15:['lidar',15],half:['free',14,512],own:['own',14,512],own12:['own',12]};
const b=await pw.chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
for(const [area,z,p,bear,vs] of views)for(const v of vs){const [src,max,ts=256]=V[v];const pg=await b.newPage({viewport:{width:412,height:620},deviceScaleFactor:2});pg.on('console',m=>console.log('  >',m.text().slice(0,200)));pg.on('pageerror',e=>console.log('  !!',String(e).slice(0,200)));pg.on('requestfailed',r=>console.log('  x',r.url().slice(0,120)));log=[];
 await pg.goto(`http://localhost:4600/page.html?v=${src}&max=${max}&ts=${ts}&lat=${A[area][0]}&lon=${A[area][1]}&z=${z}&p=${p}&b=${bear}`);await pg.waitForFunction(()=>window.done,null,{timeout:+(process.env.T??60000)}).catch(()=>console.log('timeout'));
 const u=new Map(log.map(l=>[l[1],l[2]]));const n=[area,z,p,v].join('_');await pg.screenshot({path:`${D}shots/${n}.png`});fs.writeFileSync(`${D}shots/${n}.json`,JSON.stringify([...u]));
 console.log(n,'tiles',u.size,'KB',Math.round([...u.values()].reduce((a,c)=>a+c,0)/1024));await pg.close()}
console.log('not in own form:',miss.size);process.exit(0)
