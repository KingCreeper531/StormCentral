import { find } from "./places.mjs";
const near = { lat: 35, lon: -97.5 };
const f = (q) => { const p = find(q, near)[0]; return p ? `${p.name}, ${p.region}` : "-"; };
for (const w of ["jackson", "springfield mi", "columbus ga", "columbia mo", "portland me", "aurora il", "moore", "greensburg", "franklin tn", "wayne", "clinton ms", "lincoln", "madison", "madison al", "marion", "clarksville", "lafayette", "lafayette la","mayfield","tuscaloosa","birmingham","norman","dallas","columbia","auburn","athens al","bowling green oh", "augusta ga", "charleston wv","kansas city ks","paris tn","rochester mn"]) console.log(w.padEnd(18), "one letter before:", f(w.slice(0, -1)).padEnd(32), "typed:", f(w), "| two before:", f(w.slice(0, -2)));
