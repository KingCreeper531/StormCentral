/**
 * The storms on their way to some places at some looks, by the app's own code, with every radar's entry (PLAN.md, "Silent first").
 * node later.mjs <in.json> <out.json>: [{ now, rows, places: [[lat, lon]] }] -> [[storms]]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import { placeNow } from "@/lib/rotation-told";
import { incomingStorms } from "@/lib/storm-eta";

const looks = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as { now: number; rows: Record<string, unknown>[]; places: [number, number][] }[];
const none = { inside: () => false, clear: () => true };
writeFileSync(
  process.argv[3]!,
  JSON.stringify(
    looks.map(({ now, rows, places }) => {
      const list = parseNexradAttr({ features: rows.map((properties) => ({ properties, geometry: { type: "Point", coordinates: [properties.lon, properties.lat] } })) }, { now });
      const cells = new Map(list.map((c) => [c.id, c]));
      return places.map(([lat, lon]) =>
        incomingStorms(list, { lat, lon }, now, none, 10).map((s) => ({
          ids: [s.id, ...(s.also ?? [])],
          eta: s.etaMin,
          entries: [s.id, ...(s.also ?? [])].flatMap((id) => {
            const c = cells.get(id);
            if (!c) return [];
            const p = placeNow(c, now);
            return [[p.lat, p.lon, c.maxDbz, c.topKft, c.vil, c.hailProb, c.severeHailProb, c.maxHailIn, c.meso, c.tvs ? 1 : 0]];
          }),
        })),
      );
    }),
  ),
);
