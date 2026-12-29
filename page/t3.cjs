// a warning issued after the line was gone and is back, with the late file never fetched; and phone + computer pictures
const {chromium,visit}=require('./page.cjs');const fs=require('fs');const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await chromium.launch();for(const port of [4700,4701])for(const phone of [true,false]){const v=await visit(b,port,{phone});await wait(9000);await v.p.screenshot({path:`p-${port}-${phone?'phone':'wide'}.png`});console.log(port,phone,JSON.stringify(await v.told()),v.errs);
 if(phone){await v.p.goto(`http://127.0.0.1:${port}/alerts`);await wait(5000);console.log((await v.p.evaluate(()=>document.body.innerText)).length,v.errs)}await v.c.close()}await b.close()})()
