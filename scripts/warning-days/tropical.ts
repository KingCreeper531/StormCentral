/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/**
 * What goes by zones, through the app: a hurricane's days with river floods and special weather statements, or a winter week.
 *   node tropical.mjs <folder> <day> <places.json> <from> <to> <out.json> [stays: a message that has run out stays listed] [minutes between two looks]
 * Written apart from tropical.py, which it's held against.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { checkWarnings, type EngineIO } from "../../src/lib/alerting/engine";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { readAlerts } from "../../src/lib/alerts";
import { translator } from "../../src/lib/i18n/core";
import { alertRow, openingState } from "../../src/lib/opening";
import { forgetEnded, inForce, isWarning, noteNews, readMessage, type ToldAreas } from "../../src/lib/server/push/news";
import { UNIT_PRESETS } from "../../src/lib/weather/units";

const NAMES: Record<string, string> = { "HU.W": "Hurricane Warning", "HU.A": "Hurricane Watch", "TR.W": "Tropical Storm Warning", "TR.A": "Tropical Storm Watch", "SS.W": "Storm Surge Warning", "SS.A": "Storm Surge Watch", "FL.W": "Flood Warning", "FA.W": "Flood Warning", "FL.Y": "Flood Advisory", "FA.Y": "Flood Advisory", ...Object.fromEntries(Object.entries({ WS: "Winter Storm", WW: "Winter Weather", BZ: "Blizzard", LE: "Lake Effect Snow", IS: "Ice Storm", WC: "Wind Chill", HW: "High Wind", WI: "Wind", HZ: "Hard Freeze", FZ: "Freeze" }).flatMap(([k, v]) => [[`${k}.W`, `${v} Warning`], [`${k}.A`, `${v} Watch`], [`${k}.Y`, `${v} Advisory`]])) };
const OFFSET: Record<string, number> = { AST: -4, EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7, AKDT: -8, AKST: -9, HST: -10, ChST: 10, SST: -11 };
const [, , folder, day, placesFile, from, to, out, stays = "", every = "5"] = process.argv as string[], t = translator("en");
const iso = (ms: number, h: number) => (Number.isFinite(ms) ? `${new Date(ms + h * 3_600_000).toISOString().slice(0, 19)}${h < 0 ? "-" : "+"}${String(Math.abs(h)).padStart(2, "0")}:00` : null);
const stamp = (s: string) => (s.startsWith("000000") ? NaN : Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(7, 9), +s.slice(9, 11)));
const onDay = (near: number, d: number, h: number, m: number) => { for (let k = -2; k < 9; k++) { const x = new Date(near + k * 86_400_000); if (x.getUTCDate() === d) return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), d, h, m); } return NaN; };

interface Msg { at: number; key: string; over: boolean; until: number; codes: string[]; ring: number[][]; raw: any }
const all: Msg[] = [], had = new Set<string>();
for (const f of readdirSync(folder!).filter((x) => x.startsWith(day!)))
  for (const text of readFileSync(`${folder}/${f}`, "latin1").split("\u0003")) {
    const head = /^[A-Z]{4}\d\d ([A-Z]{4}) (\d\d)(\d\d)(\d\d).*\n+(\w+)/m.exec(text.replace(/\r/g, ""));
    if (!head || head[1] === "KNHC" || had.has(text)) continue;
    had.add(text);
    let at = Date.parse(`${day}T00:00Z`) - 86_400_000;
    at = onDay(at + 2 * 86_400_000, +head[2]!, +head[3]!, +head[4]!);
    text.replace(/\r/g, "").split(/^\$\$/m).forEach((part, s) => {
      const lines = part.split("\n").map((l) => l.trimEnd()), first = lines.findIndex((l) => /^[A-Z]{2}[CZ]\d{3}[->]/.test(l));
      if (first < 0) return;
      let last = first;
      while (!/\d{6}-$/.test(lines[last] ?? "-") && last - first < 40) last++;
      const pieces = lines.slice(first, last + 1).join("").split("-").filter(Boolean), stop = /^(\d\d)(\d\d)(\d\d)$/.exec(pieces.pop() ?? "");
      if (!stop) return;
      const codes: string[] = [];
      let state = "";
      for (const p of pieces) { const m = /^([A-Z]{2}[CZ])?(\d{3})(?:>(\d{3}))?$/.exec(p); if (m) { state = m[1] ?? state; for (let k = +m[2]!; k <= +(m[3] ?? m[2]!); k++) codes.push(state + String(k).padStart(3, "0")); } }
      const purge = onDay(at, +stop[1]!, +stop[2]!, +stop[3]!), off = OFFSET[/\b\d{3,4} [AP]M (\w{3,4}) /.exec(part)?.[1] ?? ""] ?? 0;
      const vtec = lines.filter((l) => /^\/O\./.test(l)), spot = part.search(/^LAT\.\.\.LON/m), n = spot < 0 ? [] : (/^LAT\.\.\.LON([\s\d]+)/.exec(part.slice(spot))?.[1] ?? "").trim().split(/\s+/).map(Number), ring: number[][] = [];
      for (let k = 0; k + 1 < n.length; k += 2) ring.push([-(n[k + 1]! < 3000 ? 100 + n[k + 1]! / 100 : n[k + 1]! / 100), n[k]! / 100]);
      if (ring.length) ring.push(ring[0]!);
      const body = lines.slice(last + 1).filter((l) => !l.startsWith("/")).join("\n").split(/^&&|^LAT\.\.\.LON|^PRECAUTIONARY\/PREPAREDNESS/m)[0]!.trim(), headline = /^\.\.\.([\s\S]+?)\.\.\.\s*$/m.exec(body)?.[1]?.replace(/\s+/g, " ");
      const add = (key: string, event: string, action: string, begins: number, ends: number, line?: string) => {
        const over = /CAN|EXP|UPG/.test(action), id = `${head[5]}-${head[2]}${head[3]}${head[4]}-${all.length}.${s}`, earlier = key.startsWith("SPS") ? [] : all.filter((m) => m.key === key && m.codes.some((c) => codes.includes(c))).slice(-5);
        all.push({ at, key, over, until: stays ? (Number.isNaN(ends) ? purge : ends) : Math.min(purge, Number.isNaN(ends) ? Infinity : ends), codes, ring, raw: { type: "Feature", geometry: ring.length > 3 ? { type: "Polygon", coordinates: [ring] } : null, properties: {
          id, status: "Actual", messageType: over ? "Cancel" : earlier.length ? "Update" : "Alert", event, sent: iso(at, off), effective: iso(at, off), onset: iso(Number.isNaN(begins) ? at : begins, off), expires: iso(purge, off), ends: iso(ends, off), severity: event.endsWith("Warning") ? "Severe" : "Moderate", urgency: "Expected", certainty: "Likely",
          senderName: `NWS ${head[1]!.slice(1)}`, areaDesc: codes.join("; "), geocode: { UGC: codes }, affectedZones: codes.map((c) => `https://api.weather.gov/zones/${c[2] === "C" ? "county" : "forecast"}/${c}`), headline: `${event} issued by NWS ${head[1]!.slice(1)}`, description: body, instruction: null, references: earlier.map((m) => ({ identifier: m.raw.properties.id, sent: m.raw.properties.sent })), parameters: { ...(line && { VTEC: [line] }), ...(headline && { NWSheadline: [headline] }) },
        } } });
      };
      if (head[5]!.startsWith("SPS")) return add(`SPS ${head[1]} ${all.length}`, "Special Weather Statement", "NEW", NaN, NaN);
      for (const l of vtec) { const m = /^\/O\.([A-Z]{3})\.([A-Z]{4})\.([A-Z]{2}\.[A-Z])\.(\d{4})\.(\S{12})-(\S{12})\//.exec(l); if (m && NAMES[m[3]!] && m[4] !== "0000") add(`${m[2]}.${m[3]}.${m[4]}`, NAMES[m[3]!]!, m[1]!, stamp(m[5]!), stamp(m[6]!), l); }
    });
  }
all.sort((a, b) => a.at - b.at);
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
