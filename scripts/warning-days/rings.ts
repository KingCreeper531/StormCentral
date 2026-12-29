/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/**
 * How often a phone rings at a place with the usual settings, and what each ring says to somebody who heard the ones before.
 *   node rings.mjs <storms folder or -> <zones folder> <day> <places.json> <from> <to> <out.json> [zones of points.json, or -] [today: old river floods say how bad they get as today's do]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { checkWarnings, idOf, type EngineIO } from "../../src/lib/alerting/engine";
import { hashId } from "../../src/lib/alerting/format";
import { dangerLevel, endOf, eventOf } from "../../src/lib/alerting/told";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { spotOf } from "../../src/lib/alerting/watch";
import { readAlerts } from "../../src/lib/alerts";
import { UNIT_PRESETS } from "../../src/lib/weather/units";
import { messagesOf } from "./as-api";
import { byZone } from "./by-zone";

const [, , storms, zones, day, placesFile, from, to, out, pointsFile, today] = process.argv as string[], MIN = 60_000;
/** The danger a warning is about. */
const DANGER: [RegExp, string][] = [[/tornado/i, "tornado"], [/thunderstorm|marine/i, "thunderstorm"], [/flash flood/i, "flash flood"], [/flood/i, "flood"], [/storm surge/i, "surge"], [/hurricane|tropical/i, "hurricane"], [/squall/i, "squall"], [/winter|blizzard|snow|ice/i, "snow and ice"], [/chill|cold/i, "cold"], [/freeze/i, "freeze"], [/wind/i, "wind"], [/dust/i, "dust"]];
const dangerOf = (event: string) => DANGER.find(([r]) => r.test(event))?.[1] ?? event;
/** Of two winter warnings the blizzard and the ice storm are the worse ones. */
const more = (event: string) => (/blizzard|ice storm|hurricane|extreme/i.test(event) ? 0.3 : 0);
interface M { at: number; key: string; over: boolean; until: number; codes: string[]; ring: number[][]; raw: any; bad?: number; river?: string }
const all: M[] = byZone(zones!, day!, process.env.STAYS ?? "", !!today).map((m) => ({ ...m, key: m.key }));
if (storms !== "-") for (const m of messagesOf(storms!, day!)) all.push({ at: m.at, key: m.event, over: m.raw.properties.messageType === "Cancel", until: m.end, codes: [], ring: m.raw.geometry?.coordinates?.[0] ?? [], raw: m.raw });
all.sort((a, b) => a.at - b.at);
const keyById = new Map(all.map((m) => [m.raw.properties.id, m.key]));
const inside = (r: number[][], x: number, y: number) => { let odd = false; for (let i = 0; i + 1 < r.length; i++) { const [x1, y1] = r[i] as [number, number], [x2, y2] = r[i + 1] as [number, number]; if (y1 <= y !== y2 <= y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd; } return odd; };
const points: Record<string, string[]> = pointsFile && pointsFile !== "-" ? JSON.parse(readFileSync(pointsFile, "utf8")) : {};
const size = (raw: any, name: string) => Number(/[\d.]+/.exec(raw?.properties.parameters?.[name]?.[0] ?? "")?.[0] ?? 0);
const msgById = new Map(all.map((m) => [m.raw.properties.id, m]));
const rawById = new Map(all.map((m) => [m.raw.properties.id, m.raw]));

let now = 0;
Date.now = () => now;
const rings: any[] = [], days: any[] = [];
for (const p of JSON.parse(readFileSync(placesFile!, "utf8")) as { id: string; zone?: string; name: string; lat: number; lon: number; tz: string }[]) {
  if (storms !== "-" && !p.id.endsWith("middle")) continue;
  const own = p.zone ? [p.zone] : (points[`${p.lat.toFixed(4)},${p.lon.toFixed(4)}`] ?? []);
  /** Whether it can be about the place at all: a later part of the same event may only end it elsewhere. */
  const mine = all.filter((m) => (m.ring.length > 3 ? !p.zone : m.codes.some((c) => own.includes(c)) || (!p.zone && m.over && !m.codes.length)));
  const keys = new Set(mine.filter((m) => (m.ring.length > 3 ? inside(m.ring, p.lon, p.lat) : m.codes.some((c) => own.includes(c)))).map((m) => m.key)), about = mine.filter((m) => keys.has(m.key));
  const store = new Map<string, string>(), place = { id: p.id, name: p.name, lat: p.lat, lon: p.lon }, cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [place], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
  /** What was told and is on, by event; and when each danger was last on. */
  const on = new Map<string, any>(), lastOn = new Map<string, { t: number; o: any }>();
  /** What made a sound, also while a message has run out before the next one. */
  const rangEver = new Set<string>();
  const changes = [...new Set(about.flatMap((m) => [m.at, m.until]))].filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  days.push([p.id, p.tz]);
  // Only the minutes in which something can change, and the two after them.
  const minutes = new Set<number>();
  for (const c of changes) for (let k = 0; k < 3; k++) { const t = Math.ceil(c / MIN) * MIN + k * MIN; if (t >= Date.parse(from!) && t <= Date.parse(to!)) minutes.add(t); }
  minutes.add(Date.parse(from!));
  for (now of [...minutes].sort((a, b) => a - b)) {
    const newest = new Map<string, M>();
    for (const m of about) if (m.at <= now) { if (m.ring.length <= 3 && !m.codes.some((c) => own.includes(c))&& m.codes.length) continue; newest.set(m.key, m); }
    const raw = [...newest.values()].filter((m) => !m.over && m.until > now && (m.ring.length > 3 ? inside(m.ring, p.lon, p.lat) : m.codes.some((c) => own.includes(c)))).map((m) => m.raw);
    const { alerts } = readAlerts(raw, now), facts = alerts.map((a) => ({ a, key: keyById.get(a.id)!, event: a.event, danger: dangerOf(a.event), level: dangerLevel(a) + more(a.event), hail: size(rawById.get(a.id), "maxHailSize"), wind: size(rawById.get(a.id), "maxWindGust"), end: endOf(a, now), shape: !!a.geometry, bad: msgById.get(a.id)?.bad ?? 0, river: msgById.get(a.id)?.river ?? "" }));
    for (const [k, o] of on) if (!facts.some((f) => f.key === k)) { on.delete(k); lastOn.set(k, { t: now, o }); }
    const rung: [number, boolean][] = [];
    await checkWarnings(cfg, { now: () => now, fetchAlerts: async () => alerts, kvGet: (k: string) => store.get(k) ?? null, kvSet: (k: string, v: string) => void store.set(k, v), notify: (n: any) => (rung.push([n.id, !!n.silent]), true), replace: () => {}, listAt: () => now } as unknown as EngineIO);
    for (const [id, silent] of rung) {
      const f = facts.find((x) => hashId(idOf({ event: eventOf(x.a, () => undefined), level: dangerLevel(x.a) }, spotOf(place as any))) === id);
      if (!f) { rings.push({ p: p.id, t: now, event: "several", says: "several", silent }); continue; }
      // One that a new warning took over in this very moment counts as on: a winter storm warning raised to a blizzard warning.
      const gone = [...lastOn.values()].filter((x) => x.o.danger === f.danger && x.o.key !== f.key), same = [...[...on.values()].filter((o) => o.danger === f.danger), ...gone.filter((x) => now - x.t <= MIN).map((x) => x.o)], before = on.get(f.key), worst = Math.max(...same.map((o) => o.level)), end = Math.max(...same.map((o) => o.end));
      const says = !same.length ? (gone.some((x) => now - x.t <= 60 * MIN) ? "again" : "first") : f.level > worst || f.hail > Math.max(...same.map((o) => o.hail)) || f.wind > Math.max(...same.map((o) => o.wind)) ? "worse" : f.end > end ? "longer" : "nothing";
      rings.push({ silent, bad: f.bad, river: f.river, id: f.a.id, p: p.id, tz: p.tz, t: now, key: f.key, event: f.event, danger: f.danger, level: f.level, hail: f.hail, wind: f.wind, says, louder: f.level > worst, nearer: f.shape && !same.some((o) => o.shape), by: Number.isFinite(f.end - end) ? Math.round((f.end - end) / MIN) : null, left: Number.isFinite(end) ? Math.round((end - now) / MIN) : null, itself: !!before, with: [...on.values()].map((o) => o.danger), others: same.map((o) => o.event), floods: facts.filter((o) => o.danger === "flood").map((o) => ({ key: o.key, bad: o.bad, river: o.river, rang: rangEver.has(o.key), shape: o.shape })), tornado: [...on.values()].some((o) => o.danger === "tornado") });
      if (!silent) rangEver.add(f.key);
      on.set(f.key, { ...f, rang: !silent || !!before?.rang });
    }
    // A thing told about before is kept up to date without a sound.
    for (const f of facts) if (on.has(f.key)) on.set(f.key, { ...f, rang: on.get(f.key).rang });
  }
}
writeFileSync(out!, JSON.stringify({ rings, days }));
console.log(day, "messages", all.length, "places", days.length, "rings", rings.length);
