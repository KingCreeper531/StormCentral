/** The app's own storm lines for past moments: node app.mjs <drawn.json> <folder of lists> <out.json>. Built with esbuild from the app's code (README.md). */
import { readFileSync, writeFileSync } from "node:fs";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import { incomingStorms, stormOver } from "@/lib/storm-eta";

const [drawn, lists, out] = process.argv.slice(2) as [string, string, string];
const { moments, places } = JSON.parse(readFileSync(drawn, "utf8")) as { moments: { day: string; t: number }[]; places: [number, number, string][] };
/** From the minute in the list until a loop had read it (tools/tornado-live/TRY.md). */
const LATE_S = 384;
const MIN = 60_000;
const minutesTo = (at: number, now: number) => Math.max(0, Math.floor(at / MIN) - Math.floor(now / MIN)); // lib/opening.ts
const warned = { inside: () => false, clear: () => false } as never;

const rows: unknown[] = [];
const count: number[] = [];
moments.forEach(({ day, t }, m) => {
  const [head, ...lines] = readFileSync(`${lists}/${day}.csv`, "utf8").trim().split(/\r?\n/);
  const names = head!.split(",");
  const all = lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [names[i]!, v])));
  const second = (v: string) => Date.UTC(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8), +v.slice(8, 10), +v.slice(10, 12)) / 1000;
  const there = all.filter((r) => second(r.VALID!) <= t - LATE_S);
  const newest = new Map<string, string>();
  for (const r of there) if (r.VALID! > (newest.get(r.NEXRAD!) ?? "")) newest.set(r.NEXRAD!, r.VALID!);
  const features = there.filter((r) => newest.get(r.NEXRAD!) === r.VALID).map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [+r.LON!, +r.LAT!] }, properties: r }));
  const now = t * 1000;
  const cells = parseNexradAttr({ features }, { now });
  count.push(cells.length);
  places.forEach(([lat, lon], p) => {
    const at = { lat, lon };
    const over = stormOver(cells, at, now);
    incomingStorms(cells, at, now, warned).forEach((s, k) => rows.push({ m, p, k, told: minutesTo(s.arrivesAt, now), eta: (s.arrivesAt - now) / MIN, dbz: s.maxDbz, hail: s.maxHailIn, km: s.distanceKm, kt: s.speedKt, deg: s.headingDeg, radar: s.radar, lat: s.lat, lon: s.lon, over: over != null }));
  });
});
writeFileSync(out, JSON.stringify({ rows, cells: count }));
console.log(rows.length, "lines,", rows.filter((r) => (r as { k: number }).k === 0).length, "places with one; storms at a moment:", count.join(" "));
