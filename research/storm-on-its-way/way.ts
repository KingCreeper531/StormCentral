/**
 * What the app would have said of storms on their way (PLAN.md), its own code on the archive.
 * node way.mjs <in.json> <out.json>: { looks: [{ now, rows }], phones: [[lat, lon]], pages: [[lat, lon]], middle: index of the look the page is read at }
 * Built with esbuild as ../storm-over-you/replay.ts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { checkStorms, type ExtrasIO } from "@/lib/alerting/extras";
import type { WatchConfig } from "@/lib/alerting/types";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import { incomingStorms, overhead, type IncomingStorm } from "@/lib/storm-eta";
import { placeNow } from "@/lib/rotation-told";

interface Look { now: number; rows: Record<string, unknown>[] }
const { looks, phones, pages, middle, from } = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as { looks: Look[]; phones: [number, number][]; pages: [number, number][]; middle: number; from: number };
const none = { inside: () => false, clear: () => true };
const told: object[] = [];
const lines: object[] = [];
const kv = new Map<string, string>();
const settings = { enabled: true, level: "warnings", watchCurrent: false, storms: { enabled: true } };

/** Every entry of a storm, where it is now and what the radar has of it. */
const entries = (s: IncomingStorm, cells: Map<string, StormCell>, now: number) =>
  [s.id, ...(s.also ?? [])].flatMap((id) => {
    const c = cells.get(id);
    if (!c) return [];
    const p = placeNow(c, now);
    return [[p.lat, p.lon, c.maxDbz, c.topKft, c.vil, c.hailProb, c.severeHailProb, c.maxHailIn, c.meso, c.tvs ? 1 : 0, c.motion?.fromDeg ?? null, c.motion?.speedKt ?? null]];
  });

for (const [k, { now, rows }] of looks.entries()) {
  const list = parseNexradAttr({ features: rows.map((properties) => ({ properties, geometry: { type: "Point", coordinates: [properties.lon, properties.lat] } })) }, { now });
  const cells = new Map(list.map((c) => [c.id, c]));
  // Far from every storm nothing comes, and nobody has to be asked.
  const near = ([lat, lon]: [number, number]) => list.some((c) => Math.abs(c.lat - lat) < 2.4 && Math.abs(c.lon - lon) < 4);
  for (const [i, at] of phones.entries()) {
    if (!near(at)) continue;
    let storms: IncomingStorm[] = [];
    const io = {
      now: () => now,
      kvGet: (key: string) => kv.get(`${i}${key}`) ?? null,
      kvSet: (key: string, v: string) => void kv.set(`${i}${key}`, v),
      fetchIncomingStorms: async (lat: number, lon: number) => (storms = incomingStorms(list, { lat, lon }, now, none)),
      notify: () => true,
    } as unknown as ExtrasIO;
    const before = new Set(Object.keys(JSON.parse(kv.get(`${i}storms-seen`) ?? "{}")));
    const sent = await checkStorms({ settings, places: [{ id: "p", name: "Place", lat: at[0], lon: at[1] }], rules: [], units: { temp: "F", wind: "mph" }, drone: { altitudeM: 120, profileId: "mini" } } as unknown as WatchConfig, io);
    if (!sent.length || k < from) continue;
    // Those it noted as told by this look: the one it's about, and one that comes first. Told again for a new danger, it's under a name that was there.
    const seen = JSON.parse(kv.get(`${i}storms-seen`) ?? "{}") as Record<string, [number]>;
    const about = storms.filter((s) => seen[`p:${s.id}`]?.[0] === now);
    told.push({ i, now, title: sent[0]!.title.replace(/ heading for .*/, ""), again: about.some((s) => before.has(`p:${s.id}`)), storms: about.map((s) => ({ eta: s.etaMin, entries: entries(s, cells, now) })) });
  }
  if (k === middle)
    for (const [i, [lat, lon]] of pages.entries()) {
      if (!near([lat, lon])) continue;
      const p = { lat, lon };
      if (overhead(list, p, now).over) continue;
      const s = incomingStorms(list, p, now, none)[0];
      if (s) lines.push({ i, now, storms: [{ eta: s.etaMin, entries: entries(s, cells, now) }] });
    }
}
writeFileSync(process.argv[3]!, JSON.stringify({ told, lines }));
