/**
 * Makes our own radar map of the whole country (src/lib/radar/joined.ts says what comes out). It runs beside the web
 * app, as a process of its own with little of the processor and memory (vps/setup.sh), and the app hands out what it
 * writes. When it stops, the app shows NOAA's map.
 *
 *   npx esbuild mosaic/main.ts --bundle --platform=node --format=esm --target=node22 --outfile=mosaic.mjs
 *   node mosaic.mjs <folder>
 */
import path from "node:path";

import { NEXRAD_SITES } from "@/lib/radar/sites";
import { Bucket } from "../../mosaic-link/bucket";
import { Forecast } from "../../mosaic-link/forecast";
import { Scores } from "../../mosaic-link/score";
import model from "../../mosaic-link/model.json" with { type: "json" };
import { Store } from "../../mosaic-link/store";
import { getTables } from "../../mosaic-link/tables";
import wanted from "../../mosaic-link/tables.json" with { type: "json" };
import { Watch } from "../../mosaic-link/watch";

const dir = process.argv[2];
if (!dir) {
  console.error("Which folder? node mosaic.mjs <folder>");
  process.exit(2);
}
/** The mainland's radars. Alaska, Hawaii, Puerto Rico and Guam have no neighbours to join with. */
const sites = NEXRAD_SITES.filter(([id]) => id.startsWith("K")).map(([id, , , lat, lon, heightM]) => ({ id: id.slice(1), lat, lon, heightM }));
const ticks = () => performance.now();
const store = new Store(dir, sites, ticks);
await store.start();
const tables = await getTables(path.join(dir, "tables"), wanted).catch((e) => {
  console.log(`No tables of what's around the radars (${e instanceof Error ? e.message : String(e)}). The simpler rules clean the map until the next start.`);
  return null;
});
const bucket = new Bucket(process.env.REPLAY!, ticks);
const watch = new Watch({ sites, bucket, store, ticks, ...(tables && { rain: { model, tables, version: wanted.version, forecast: new Forecast() } }) });
const scores = new Scores(dir, sites, store, ticks, () => bucket.now(), () => ({ scans: watch.scans }));
setInterval(() => scores.watchMemory(), 1000).unref();
// the self-scoring, once, in the busiest stretch: what it adds to memory
setTimeout(() => { const c = process.cpuUsage(), t = Date.now(); console.log("scoring: memory before", Math.round(process.memoryUsage.rss() / 1e6)); scores.one(+(process.env.BACK ?? 30) * 60_000).then(() => { const d = process.cpuUsage(c); console.log("scored in", (Date.now() - t) / 1000, "s, memory after", Math.round(process.memoryUsage.rss() / 1e6)); }, (e) => console.log("scoring failed", String(e))); }, +(process.env.SCORE_AFTER ?? 60) * 60_000);
await watch.run();
