/**
 * Makes our own radar map of the whole country (src/lib/radar/joined.ts says what comes out). It runs beside the web
 * app, as a process of its own with little of the processor and memory (vps/setup.sh), and the app hands out what it
 * writes. When it stops, the app shows NOAA's map.
 *
 *   npx esbuild mosaic/main.ts --bundle --platform=node --format=esm --target=node22 --outfile=mosaic.mjs
 *   node mosaic.mjs <folder>
 */
import path from "node:path";
import { L3_BUCKET } from "@/lib/pro/nexrad/aws";
import { SITES_WITH_HEIGHT } from "@/lib/radar/site-heights";
import { Bucket } from "./bucket";
import { Forecast } from "./forecast";
import { Scores } from "./score";
import model from "./model.json" with { type: "json" };
import { Store } from "./store";
import { getTables } from "./tables";
import wanted from "./tables.json" with { type: "json" };
import { Watch } from "./watch";

const dir = process.argv[2];
if (!dir) {
  console.error("Which folder? node mosaic.mjs <folder>");
  process.exit(2);
}
/** The mainland's radars. Alaska, Hawaii, Puerto Rico and Guam have no neighbours to join with. */
const sites = SITES_WITH_HEIGHT.filter(([id]) => id.startsWith("K")).map(([id, , , lat, lon, heightM]) => ({ id: id.slice(1), lat, lon, heightM }));
const ticks = () => performance.now();
const store = new Store(dir, sites, ticks);
await store.start();
const tables = await getTables(path.join(dir, "tables"), wanted).catch((e) => {
  console.log(`No tables of what's around the radars (${e instanceof Error ? e.message : String(e)}). The simpler rules clean the map until the next start.`);
  return null;
});
const bucket = new Bucket(L3_BUCKET, ticks);
const watch = new Watch({ sites, bucket, store, ticks, ...(tables && { rain: { model, tables, version: wanted.version, forecast: new Forecast() } }) });
void new Scores(dir, sites, store, ticks, () => bucket.now(), () => ({ scans: watch.scans })).run();
await watch.run();
