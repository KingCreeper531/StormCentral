/**
 * Makes our own radar map of the whole country (src/lib/radar/joined.ts says what comes out). It runs beside the web
 * app, as a process of its own with little of the processor and memory (vps/setup.sh), and the app hands out what it
 * writes. When it stops, the app shows NOAA's map.
 *
 *   npx esbuild mosaic/main.ts --bundle --platform=node --format=esm --target=node22 --outfile=mosaic.mjs
 *   node mosaic.mjs <folder>
 */
import { L3_BUCKET } from "@/lib/pro/nexrad/aws";
import { NEXRAD_SITES } from "@/lib/radar/sites";
import { Bucket } from "./bucket";
import { Store } from "./store";
import { Watch } from "./watch";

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
await new Watch({ sites, bucket: new Bucket(L3_BUCKET, ticks), store, ticks }).run();
