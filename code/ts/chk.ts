import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { readMap } from "../../mosaic-link/noaa";
import { stationsAt } from "../../mosaic-link/stations";
const [, , id, out] = process.argv as string[];
const t0 = Date.now(); const c = process.cpuUsage(); const g = await readMap(new Uint8Array(readFileSync(`raw/${id}/base.gz`))); console.log("map s", (Date.now() - t0) / 1e3, process.cpuUsage(c).user / 1e6, "MB", process.resourceUsage().maxRSS / 1e3); writeFileSync(out!, g);
const T = JSON.parse(gunzipSync(readFileSync(`truth/${id}.json.gz`)).toString()); const base = Math.floor(Date.parse(T.time) / 60000) * 60000 + 600000; const s = await stationsAt(base);
const by = new Map(s.map((x) => [`${x.lat.toFixed(3)},${x.lon.toFixed(3)}`, x.fell])); let same = 0, diff = 0, none = 0;
for (const x of T.stations) { const w = x.line[T.back + 10]; if (w === "?") continue; const f = by.get(`${x.lat.toFixed(3)},${x.lon.toFixed(3)}`); if (!f) none++; else if ((f !== "nothing") === (w !== ".")) same++; else diff++; }
console.log(id, s.length, "stations; same", same, "different", diff, "only in the first", none);
