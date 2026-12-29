import { readFileSync, writeFileSync } from "node:fs";
import { parseNexradAttr } from "@/lib/feeds/storm-parse";
import * as eta from "@/lib/storm-eta";
import { rainKind } from "@/lib/only-rain";
import { lowLiquid } from "@/lib/storm-word";
import { stormToAnnounce } from "@/lib/alerting/extras";
const { now, rows, places, cold } = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const cells = parseNexradAttr({ features: rows.map((properties: any) => ({ properties, geometry: { type: "Point", coordinates: [properties.lon, properties.lat] } })) }, { now });
const by = new Map(cells.map((c) => [c.id, c])); const none = { inside: () => false, clear: () => true } as any; const out: any[] = [];
places.forEach(([lat, lon]: number[], i: number) => {
  const near = cells.filter((c) => Math.abs(c.lat - lat!) < 2.4 && Math.abs(c.lon - lon!) < 4); if (near.length < 6) return;
  const p = { lat: lat!, lon: lon! };
  const every = eta.incomingStorms(near, p, now, none, Infinity).map((s: any) => { const low = rainKind(s) ? lowLiquid([s.id, ...(s.also ?? [])].flatMap((id: string) => by.get(id) ?? [])) : null; return { ...s, ...(rainKind(s) && { onlyRain: true }), ...(low && (!cold[i] ? { quiet: true } : low === "least" ? { echo: true } : {})) }; });
  if (every.length <= 5) return;
  const first = new Set(eta.incomingStorms(near, p, now, none, 5).map((s) => s.id));
  let list: any[];
  if ((eta as any).withOthers) list = (eta as any).withOthers(every, (s: any) => first.has(s.id), (s: any) => !!s.quiet || !!s.echo, 5);
  else { const loud = every.some((s: any) => first.has(s.id) && s.quiet) ? every.filter((s: any) => !s.quiet).slice(0, 5) : []; list = every.filter((s: any) => first.has(s.id) || loud.includes(s)); }
  const sorted = [...list].sort((a, b) => +!!a.echo - +!!b.echo || a.arrivesAt - b.arrivesAt);
  const lead = (sorted.find((s) => s.tvs || (s.meso ?? 0) >= 5) ?? sorted[0]);
  const told = stormToAnnounce(list.filter((s) => !s.quiet), () => null);
  const d = (s: any) => s && [s.id, s.maxDbz, s.maxHailIn, s.level, Math.round(s.etaMin), s.echo ? "e" : s.quiet ? "q" : ""];
  out.push([i, every.length, list.map((s) => s.id), d(lead), d(told), every.map(d)]);
});
writeFileSync(process.argv[3]!, JSON.stringify(out));
