/**
 * What the app would have said (PLAN.md): its own code on Iowa State's archive of the storms it reads.
 * Built with esbuild against the app's src, called by replay.py:  node replay.mjs <in.json> <out.json>
 * In: { now, rows: archive rows as the feed sends them, places: [[lat, lon]], coming: how many of the places are asked for arrivals too }.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import { incomingStorms, isNotableCell, OVER_KM, overhead } from "@/lib/storm-eta";
import { overheadNow } from "@/lib/opening";
import { isRotating, placeNow } from "@/lib/rotation-told";
import { rainKind } from "@/lib/only-rain";
import { haversineKm } from "@/lib/geo";
import { CELL_OLD_MS } from "@/lib/feeds/cell-track";

const { now, rows, places, coming } = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as { now: number; rows: Record<string, unknown>[]; places: [number, number][]; coming: number };
const cells = parseNexradAttr({ features: rows.map((properties) => ({ properties, geometry: { type: "Point", coordinates: [properties.lon, properties.lat] } })) }, { now });
const strong = cells.filter((c) => isNotableCell(c) && now - Date.parse(c.time) <= CELL_OLD_MS).map((c) => ({ c, at: placeNow(c, now) }));
/** Nobody knows of a warning: that only makes rotation lead or not, and the warnings are laid on afterwards. */
const none = { inside: () => false, clear: () => true };
const byId = new Map(cells.map((c) => [c.id, strong.findIndex((s) => s.c === c)]));
const said: unknown[] = [];
places.forEach(([lat, lon], i) => {
  const p = { lat, lon };
  const near = strong.filter((s) => Math.abs(s.at.lat - lat) < 0.7 && Math.abs(s.at.lon - lon) < 1.1);
  if (near.some((s) => haversineKm(s.at, p) <= OVER_KM)) {
    const o = overhead(cells, p, now);
    said.push([i, "over", overheadNow({ tracksAt: now, failing: false, over: o.over }, now), strong.flatMap((s, k) => (haversineKm(s.at, p) <= OVER_KM ? [k] : [])), 0]);
  } else if (i < coming && near.length) {
    const first = incomingStorms(cells, p, now, none)[0];
    if (first && first.etaMin <= 15) said.push([i, "comes", isRotating(first) ? "rotating" : (first.maxHailIn ?? 0) >= 0.5 ? "hail" : rainKind(first) ? "rain" : "strong", [first.id, ...(first.also ?? [])].map((id) => byId.get(id)!).filter((k) => k >= 0), first.etaMin]);
  }
});
writeFileSync(process.argv[3]!, JSON.stringify({ cells: strong.map(({ c, at }) => [at.lat, at.lon, c.maxDbz, c.topKft, c.vil, c.hailProb, c.severeHailProb, c.maxHailIn, c.meso, c.tvs ? 1 : 0, (now - Date.parse(c.time)) / 60000, c.rangeKm, c.maxDbzHeightKft, c.radar]), said }));
