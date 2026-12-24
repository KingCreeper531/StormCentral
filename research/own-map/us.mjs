import { createRequire } from "node:module"; import fs from "node:fs";
const require=createRequire("WORK/wt/smooth/package.json");
const t=require("us-atlas/states-10m.json"); const { feature }=require("topojson-client");
fs.writeFileSync(process.argv[2], JSON.stringify(feature(t,t.objects.states)));
