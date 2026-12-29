import {World,App,desk,wait,say} from "./lib.mjs";import {spawnSync} from "node:child_process";
const w=await new World().start(),d=await desk("ag");const a=await new App(w).start();await a.page(60);
const g=a.args();const r=spawnSync("/home/user/away/node_modules/electron/dist/electron",g,{env:a.env(),encoding:"utf8",timeout:20000});say(r.status,r.signal,r.stderr.slice(-600));say(a.log());await a.stop();d.stop();process.exit()
