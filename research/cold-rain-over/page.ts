/** What stands over a place and what is on its way there (RULE.md): the app's own code on the archive. `node page.mjs <in.json> <out.json>`: { now, rows, places } to [place, whether all over it may be no storm, going by, on its way: [minutes, whether it's an echo, where its entries are]] for each with something over it. */
import { readFileSync, writeFileSync } from "node:fs";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import { incomingStorms, overCells, overhead, passingStorms } from "@/lib/storm-eta";
import { rainKind } from "@/lib/only-rain";
import { placeNow } from "@/lib/rotation-told";
import { lowLiquid, mayBeNone } from "@/lib/storm-word";

const { now, rows, places } = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as { now: number; rows: Record<string, unknown>[]; places: [number, number][] };
const cells = parseNexradAttr({ features: rows.map((properties) => ({ properties, geometry: { type: "Point", coordinates: [properties.lon, properties.lat] } })) }, { now });
const byId = new Map(cells.map((c) => [c.id, c]));
// Nobody knows of a warning here: they're laid on afterwards.
const none = { inside: () => false, clear: () => true };
const out: unknown[] = [];
places.forEach(([lat, lon], i) => {
  const near = cells.filter((c) => Math.abs(c.lat - lat) < 2.4 && Math.abs(c.lon - lon) < 4);
  const p = { lat, lon };
  if (!near.length || overhead(near, p, now).over == null) return;
  const storms = incomingStorms(near, p, now, none, Infinity).filter((s) => !s.over);
  out.push([i, +overCells(near, p, now).every(mayBeNone), passingStorms(near, p, now, none).length, storms.map((s) => {
    const all = [s.id, ...(s.also ?? [])].flatMap((id) => byId.get(id) ?? []);
    return [Math.round(s.etaMin * 10) / 10, +(rainKind(s) && lowLiquid(all) === "least"), all.map((c) => { const q = placeNow(c, now); return [q.lat, q.lon]; })];
  })]);
});
writeFileSync(process.argv[3]!, JSON.stringify(out));
