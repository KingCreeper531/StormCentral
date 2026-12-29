/** What Daily would lead with (RULE.md): the app's own code on the archive. `node page.mjs <in.json> <out.json>`: { now, rows, places } to one line for each place with something on its way, over it or passing. */
import { readFileSync, writeFileSync } from "node:fs";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import { incomingStorms, overhead, passingStorms } from "@/lib/storm-eta";
import { rainKind } from "@/lib/only-rain";
import { placeNow } from "@/lib/rotation-told";
import { lowLiquid } from "@/lib/storm-word";

const { now, rows, places } = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as { now: number; rows: Record<string, unknown>[]; places: [number, number][] };
const cells = parseNexradAttr({ features: rows.map((properties) => ({ properties, geometry: { type: "Point", coordinates: [properties.lon, properties.lat] } })) }, { now });
const byId = new Map(cells.map((c) => [c.id, c]));
// Nobody knows of a warning here: they're laid on afterwards.
const none = { inside: () => false, clear: () => true };
const out: unknown[] = [];
places.forEach(([lat, lon], i) => {
  const near = cells.filter((c) => Math.abs(c.lat - lat) < 2.4 && Math.abs(c.lon - lon) < 4);
  if (!near.length) return;
  const p = { lat, lon };
  const [storms, over, passing] = [incomingStorms(near, p, now, none, Infinity), overhead(near, p, now).over != null, passingStorms(near, p, now, none).length];
  if (!storms.length && !over && !passing) return;
  out.push([i, +over, passing, storms.map((s) => {
    const all = [s.id, ...(s.also ?? [])].flatMap((id) => byId.get(id) ?? []);
    return [Math.round(s.etaMin * 10) / 10, +(rainKind(s) && lowLiquid(all) === "least"), all.map((c) => { const q = placeNow(c, now); return [q.lat, q.lon]; })];
  })]);
});
writeFileSync(process.argv[3]!, JSON.stringify(out));
