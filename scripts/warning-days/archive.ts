/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports -- a tool that reads old bulletins, not part of the app */
/** The other way in: what the radar's look back and the stand-in list read, the archive's own list at a moment. node archive.mjs <sbw.geojson files...>: one line of JSON each. */
import { readFileSync } from "node:fs";
import { parseIemWarnings } from "../../src/lib/feeds/iem-warnings";
import { byDanger } from "../../src/lib/warning-advice";
for (const f of process.argv.slice(2)) {
  const d = JSON.parse(readFileSync(f, "utf8"));
  const by = new Map<string, any>(d.features.map((x: any) => [`iem-${x.id}`, x.properties]));
  console.log(JSON.stringify([f, parseIemWarnings(d.features).sort(byDanger).map((a) => { const p = by.get(a.id); return [`${p.product_id.split("-")[1]}.${p.phenomena}.${p.significance}.${String(p.eventid).padStart(4, "0")}`, Date.parse(a.ends!) / 1000, a.tags, (a.geometry as any).coordinates]; })]));
}
