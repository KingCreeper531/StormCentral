/**
 * How many "storm heading for ..." notifications a month brings today: the app's own code on Iowa State's archive of the
 * storms, one look every so many minutes, as a phone in the background looks (15) or an open page does (2).
 * Built with esbuild as ../storm-over-you/replay.ts:  node today.mjs <in.json>  ({ places, rows, from, to, every })
 */
import { readFileSync } from "node:fs";
import { checkStorms, type ExtrasIO } from "@/lib/alerting/extras";
import type { WatchConfig } from "@/lib/alerting/types";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import { incomingStorms } from "@/lib/storm-eta";

const { places, rows, from, to, every } = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as { places: { id: string; name: string; lat: number; lon: number }[]; rows: Record<string, unknown>[]; from: number; to: number; every: number };
const none = { inside: () => false, clear: () => true };
/** The scans of each radar, the oldest first. */
const scans = new Map<string, [number, Record<string, unknown>[]][]>();
for (const r of rows) {
  const radar = String(r.nexrad);
  const list = scans.get(radar) ?? scans.set(radar, []).get(radar)!;
  const at = Date.parse(String(r.valid));
  if (list.at(-1)?.[0] !== at) list.push([at, []]);
  list.at(-1)![1].push(r);
}
const next = new Map([...scans.keys()].map((k) => [k, 0]));
const kv = new Map<string, string>();
const out: object[] = [];
const cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, storms: { enabled: true } }, places, rules: [], units: { temp: "F", wind: "mph" }, drone: { altitudeM: 120, profileId: "mini" } } as unknown as WatchConfig;
for (let now = from; now < to; now += every * 60_000) {
  const list = [...scans].flatMap(([radar, all]) => {
    let i = next.get(radar)!;
    // A scan is in Iowa State's list some three minutes later.
    while (i < all.length && all[i]![0] <= now - 3 * 60_000) i++;
    next.set(radar, i);
    const newest = all[i - 1];
    return newest && now - newest[0] <= 45 * 60_000 ? newest[1] : [];
  });
  if (!list.length) continue;
  const cells = parseNexradAttr({ features: list.map((properties) => ({ properties, geometry: { type: "Point", coordinates: [properties.lon, properties.lat] } })) }, { now });
  const at = new Map<string, ReturnType<typeof incomingStorms>>();
  const io = {
    now: () => now,
    kvGet: (k: string) => kv.get(k) ?? null,
    kvSet: (k: string, v: string) => void kv.set(k, v),
    fetchIncomingStorms: async (lat: number, lon: number) => {
      const s = incomingStorms(cells, { lat, lon }, now, none);
      at.set(`${lat},${lon}`, s);
      return s;
    },
    notify: () => true,
  } as unknown as ExtrasIO;
  for (const n of await checkStorms(cfg, io)) {
    const p = places.find((x) => n.title.endsWith(x.name))!;
    out.push({ t: new Date(now).toISOString(), place: p.name, title: n.title.replace(/ heading for .*/, ""), body: n.body });
  }
}
console.log(JSON.stringify(out));
