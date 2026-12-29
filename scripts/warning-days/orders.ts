/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/**
 * Which of a place's warnings the widget names and what a phone tells first, with the watches and the orders of those days,
 * and one made-up order at every place: node orders.mjs <storms folder> <folder of watches, floods and orders> <day> <places.json> <from> <to> <out.json> <made up: yes or no>
 * Four places on a phone, looked at every 15 minutes. Run with two states of the app and compared by orders.py.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { checkWarnings, type EngineIO } from "../../src/lib/alerting/engine";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { widgetSnapshot } from "../../src/lib/alerting/widget";
import { readAlerts } from "../../src/lib/alerts";
import { openingState } from "../../src/lib/opening";
import { translator } from "../../src/lib/i18n/core";
import { UNIT_PRESETS } from "../../src/lib/weather/units";
import { messagesOf } from "./as-api";
import { byZone } from "./by-zone";

const [, , storms, others, day, placesFile, from, to, out, madeUp] = process.argv as string[], MIN = 60_000, t = translator("en");
interface M { at: number; key: string; over: boolean; until: number; codes: string[]; ring: number[][]; raw: any }
const inside = (r: number[][], x: number, y: number) => { let odd = false; for (let i = 0; i + 1 < r.length; i++) { const [x1, y1] = r[i] as [number, number], [x2, y2] = r[i + 1] as [number, number]; if (y1 <= y !== y2 <= y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd; } return odd; };
const all: M[] = byZone(others!, day!, "stays");
for (const m of messagesOf(storms!, day!)) all.push({ at: m.at, key: m.event, over: m.raw.properties.messageType === "Cancel", until: m.end, codes: m.raw.properties.geocode.UGC, ring: m.raw.geometry?.coordinates?.[0] ?? [], raw: m.raw });
const iso = (ms: number) => new Date(ms).toISOString();
const order = (id: string, event: string, severity: string, at: number, begins: number, until: number, codes: string[], description = ""): M => ({ at, key: id, over: false, until, codes, ring: [], raw: { type: "Feature", geometry: null, properties: { id, status: "Actual", messageType: "Alert", event, sent: iso(at), effective: iso(at), onset: iso(begins), expires: iso(until), ends: null, severity, urgency: "Immediate", certainty: "Observed", senderName: "x", areaDesc: "", geocode: { UGC: codes }, affectedZones: [], headline: `${event} issued`, description, instruction: null, references: [], parameters: {} } } });
const near = (d: number, h: number, m: number) => { for (let k = 0; k < 6; k++) { const x = new Date(Date.parse(`${day}T00:00Z`) + k * 86_400_000); if (x.getUTCDate() === d) return x.getTime() + h * 3_600_000 + m * MIN; } return NaN; };
for (const [pil, event] of Object.entries({ EVI: "Evacuation Immediate", LAE: "Local Area Emergency", CEM: "Civil Emergency Message", FRW: "Fire Warning" })) {
  const f = `${others}/${day}-${pil}.txt`;
  if (!existsSync(f)) continue;
  for (const b of readFileSync(f, "latin1").split("\u0003")) {
    const h = /^WOUS\d\d [A-Z]{4} (\d\d)(\d\d)(\d\d)/m.exec(b), u = /^([A-Z]{2}C\d{3}(?:-\d{3})*)-(\d\d)(\d\d)(\d\d)-/m.exec(b.replace(/\r/g, ""));
    if (!h || !u) continue;
    const state = u[1]!.slice(0, 3), at = near(+h[1]!, +h[2]!, +h[3]!);
    all.push(order(`${pil}-${h[1]}${h[2]}${h[3]}-${u[1]}`, event, "Unknown", at, at, near(+u[2]!, +u[3]!, +u[4]!), u[1]!.split("-").map((c) => (c.length === 3 ? state + c : c)), b));
  }
}
const KINDS = ["Evacuation Immediate", "Shelter In Place Warning", "Fire Warning", "Civil Danger Warning"], SEVERITY = ["Severe", "Unknown", "Extreme"];
const places = (JSON.parse(readFileSync(placesFile!, "utf8")) as { id: string; name: string; lat: number; lon: number; tz: string }[]).map((p, i) => {
  // Its counties: those of the warning it was chosen for.
  const own = all.find((m) => p.id.startsWith(m.key) && m.ring.length > 3), counties = (own?.codes ?? []).filter((c) => c[2] === "C");
  const mine = all.filter((m) => (m.ring.length > 3 ? inside(m.ring, p.lon, p.lat) : !m.over && m.codes.some((c) => counties.includes(c))) || (m.over && m.codes.some((c) => counties.includes(c)))), first = mine[0]?.at ?? NaN;
  if (madeUp === "yes" && Number.isFinite(first)) { const at = first + (i % 5) * 20 * MIN; mine.push(order(`made-up ${p.id}`, KINDS[i % 4]!, SEVERITY[i % 3]!, at, at + (i % 6 === 5 ? 90 * MIN : 0), at + 240 * MIN, [])); }
  return { ...p, mine: mine.sort((a, b) => a.at - b.at) };
});
let now = 0;
Date.now = () => now;
const widgets: any[] = [], told: any[] = [];
for (let g = 0; g < places.length; g += 4) {
  const four = places.slice(g, g + 4), kv = new Map<string, string>(), was = new Map<string, string>();
  const cfg = { settings: { enabled: true, level: "all", watchCurrent: false, custom: false }, places: four.map(({ id, name, lat, lon }) => ({ id, name, lat, lon })), rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
  for (now = Date.parse(from!); now <= Date.parse(to!); now += 5 * MIN) {
    const lists = new Map(four.map((p) => {
      const newest = new Map<string, M>();
      for (const m of p.mine) if (m.at <= now) { if (!m.ring.length || m.over || inside(m.ring, p.lon, p.lat)) newest.set(m.key, m); }
      return [p.id, readAlerts([...newest.values()].filter((m) => !m.over && m.until > now).map((m) => m.raw), now).alerts] as const;
    }));
    const about = (a: any) => a && [a.event, a.tags.join(), a.onset && Date.parse(a.onset) > now ? "later" : "now", a.id];
    for (const p of four) {
      const local = lists.get(p.id)!;
      if (!local.length) continue;
      const w = widgetSnapshot(p as any, "F", null, local, now).alert as any;
      const o = openingState({ place: p, local, national: [], country: { at: now, whole: true }, unknown: false, checkedAt: now } as any, { t, units: UNIT_PRESETS.imperial, now, timeZone: p.tz } as any);
      const s = [w && [w.event, w.from ? "later" : "now", w.id], about(o.warning?.alert), about(o.alerts[0]), local.map(about)];
      if (JSON.stringify(s) !== was.get(p.id)) widgets.push([now, p.id, ...s]);
      was.set(p.id, JSON.stringify(s));
    }
    if ((now / MIN) % 15) continue;
    const notes: string[][] = [];
    await checkWarnings(cfg, { now: () => now, fetchAlerts: async (lat: number, lon: number) => lists.get(four.find((x) => x.lat === lat && x.lon === lon)!.id)!, kvGet: (k: string) => kv.get(k) ?? null, kvSet: (k: string, v: string) => void kv.set(k, v), notify: (n: any) => (notes.push([n.title, n.body, n.silent ? "silent" : ""]), true), replace: () => {}, listAt: () => now } as unknown as EngineIO);
    if (notes.length) told.push([now, g, notes, Object.fromEntries(four.map((p) => [p.name, lists.get(p.id)!.map(about)]))]);
  }
}
writeFileSync(out!, JSON.stringify({ widgets, told }));
console.log("widgets", widgets.length, "checks with news", told.length, "notifications", told.reduce((n, x) => n + x[2].length, 0));
