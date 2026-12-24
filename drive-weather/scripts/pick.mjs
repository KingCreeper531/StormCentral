// which of the 40 published trips count: decided before any route was worked out
// left out: end point vague or guessed (2,10,29), only a lower limit (38), sources that disagree or round (6,11,36,39), weakest source (22), no miles and worded by the search tool (35)
import fs from "node:fs";const T=JSON.parse(fs.readFileSync("../trips.json"));const out=new Set([2,6,10,11,22,29,35,36,38,39]);
// parks: the point the page names, from general knowledge, to about 1 km
const P={"Ozette":[48.154,-124.669],"Staircase":[47.516,-123.329],"Jewel Cave":[43.730,-103.829],"Devils Tower":[44.590,-104.698],"Wind Cave":[43.556,-103.478],"Hovenweep":[37.386,-109.076],"South Rim":[36.057,-112.137],"North Rim":[36.200,-112.053],"Paradise":[46.786,-121.735],"Yosemite Valley":[37.748,-119.588],"Hurricane Ridge":[47.969,-123.498],"Big Stump":[36.719,-118.965],"Ash Mountain":[36.488,-118.836],"White Sands":[32.780,-106.172]};
const {placeSearch}=await import("./ps.mjs");const f=await placeSearch();
const at=s=>{for(const k in P)if(s.includes(k))return P[k];const r=f(s,null)[0];if(!r)throw s;console.log("  ",s,"=",r.name,r.region??r.admin1??"",r.lat,r.lon);return[r.lat,r.lon]};
const o=T.flatMap((t,i)=>out.has(i)?[]:[{i,from:t.from,to:t.to,a:at(t.from),b:at(t.to),h:[t.hours_min,t.hours_max],mi:t.miles,kind:t.kind}]);fs.writeFileSync("picked.json",JSON.stringify(o));console.log(o.length);
