/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/**
 * What goes by zones, through the app: a hurricane's days with river floods and special weather statements, or a winter week.
 *   node tropical.mjs <folder> <day> <places.json> <from> <to> <out.json> [stays: a message that has run out stays listed] [minutes between two looks]
 * Written apart from tropical.py, which it's held against.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { checkWarnings, type EngineIO } from "../../src/lib/alerting/engine";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { readAlerts } from "../../src/lib/alerts";
import { translator } from "../../src/lib/i18n/core";
import { alertRow, openingState } from "../../src/lib/opening";
import { forgetEnded, inForce, isWarning, noteNews, readMessage, type ToldAreas } from "../../src/lib/server/push/news";
import { UNIT_PRESETS } from "../../src/lib/weather/units";
import { byZone, type Msg } from "./by-zone";

const [, , folder, day, placesFile, from, to, out, stays = "", every = "5"] = process.argv as string[], t = translator("en");

const all = byZone(folder!, day!, stays);
const byId = new Map(all.map((m) => [m.raw.properties.id, m.key]));
const inside = (r: number[][], x: number, y: number) => { let odd = false; for (let i = 0; i + 1 < r.length; i++) { const [x1, y1] = r[i] as [number, number], [x2, y2] = r[i + 1] as [number, number]; if (y1 <= y !== y2 <= y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd; } return odd; };
const states: any[] = [], notes: any[] = [], shows: any[] = [], push: any[] = [];
let now = 0;
/** Which warning a notification is for: by its name and its end, among those listed. */
const keyOf = (local: any[], n: any) => { const same = local.filter((a) => n.title.startsWith(`${a.event}:`)); return byId.get((same.find((a) => n.body.includes(a.headline ?? "?")) ?? same[0])?.id) ?? "?"; };
Date.now = () => now;
for (const p of JSON.parse(readFileSync(placesFile!, "utf8")) as { id: string; zone: string; name: string; lat: number; lon: number; tz: string }[]) {
  // By zones: the newest message naming the zone. By outline: the event's newest message, wherever its outline is now.
  const mine = all.filter((m) => (p.zone ? !m.ring.length && m.codes.includes(p.zone) : m.ring.length > 3 || m.over)), store = new Map<string, string>();
  let was = "", shown = "[]";
  /** The notifications on the screen, by id, and which warning each is for. */
  const screen = new Map<number, string>();
  for (now = Date.parse(from!); now <= Date.parse(to!); now += +every * 60_000) {
    const newest = new Map<string, Msg>();
    for (const m of mine) if (m.at <= now) newest.set(m.key, m);
    const raw = [...newest.values()].filter((m) => !m.over && m.until > now && (p.zone || inside(m.ring, p.lon, p.lat))).map((m) => m.raw);
    const { alerts: local, unread } = readAlerts(raw, now), say = { t, units: UNIT_PRESETS.imperial, now, timeZone: p.tz } as any;
    if (unread.length) throw new Error("unread");
    const o = openingState({ place: p, local, national: [], country: { at: now, whole: true }, unknown: false, checkedAt: now } as any, say);
    const s = JSON.stringify(o.alerts.map((a) => { const r = alertRow(a, say); return [byId.get(a.id), r.name, r.until]; }));
    if (s !== was) states.push([now, p.id, JSON.parse((was = s))]);
    const cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [p], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
    await checkWarnings(cfg, { now: () => now, fetchAlerts: async () => local, kvGet: (k: string) => store.get(k) ?? null, kvSet: (k: string, v: string) => void store.set(k, v), notify: (n: any) => { notes.push([now, p.id, n.id, n.title, n.body]); screen.set(n.id, keyOf(local, n)); return true; }, replace: (id: number, n: any) => { if (!n) screen.delete(id); }, listAt: () => now } as unknown as EngineIO);
    const s2 = JSON.stringify([...new Set(screen.values())].sort());
    if (s2 !== shown) shows.push([now, p.id, JSON.parse((shown = s2))]);
  }
}
/** Our server's news, for every zone: minute by minute, as it asks. */
const told: ToldAreas = {};
let seen = 0;
if (!folder!.includes("ian"))
  for (now = Date.parse(from!); now <= Date.parse(to!); now += 60_000) {
    if (seen < all.length && all[seen]!.at > now) { forgetEnded(told, now); continue; }
    while (seen < all.length && all[seen]!.at <= now) seen++;
    const back = all.filter((m) => m.at <= now && m.at > now - 15 * 60_000).map((m) => readMessage(m.raw, now));
    for (const m of inForce(back).filter((x) => isWarning(x.a)).sort((a, b) => Date.parse(a.a.sent) - Date.parse(b.a.sent))) { const n = noteNews(told, m, now); if (n) for (const c of n.codes ?? []) push.push([now, c.split("/")[1], byId.get(m.a.id), n.why]); }
  }
writeFileSync(out!, JSON.stringify({ states, notes, shows, push }));
console.log("messages", all.length, "states", states.length, "notifications", notes.length);
