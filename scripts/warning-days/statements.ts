/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/**
 * Special Weather Statements on devices asleep: node statements.mjs <file.txt> <first day> <out.json>
 * Through what our server makes of them (noteNews, packNews), what a browser shows (notesFor) and a phone's own look (checkWarnings).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { checkWarnings, type EngineIO } from "../../src/lib/alerting/engine";
import { dangerLevel } from "../../src/lib/alerting/told";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { readAlerts } from "../../src/lib/alerts";
import type { Kept, Store } from "../../src/lib/push/store";
import { notesFor, type Note, type TellIO } from "../../src/lib/push/tell";
import { zoneKey } from "../../src/lib/push/zones";
import { inForce, isWarning, noteNews, packNews, readMessage, type ToldAreas } from "../../src/lib/server/push/news";
import { UNIT_PRESETS } from "../../src/lib/weather/units";

const [, , file, day, out] = process.argv as string[];
const MIN = 60_000, SLEEPS = [0, 10, 30, 60, 120], LATER = 4 * 60 * MIN;
let now = 0;
Date.now = () => now;
// Nothing here asks the network.
globalThis.fetch = async () => { throw new Error("no network in this tool"); };
const OFFSET: Record<string, string> = { EST: "-05:00", EDT: "-04:00", CST: "-06:00", CDT: "-05:00", MST: "-07:00", MDT: "-06:00", PST: "-08:00", PDT: "-07:00", AST: "-04:00", AKST: "-09:00", AKDT: "-08:00", HST: "-10:00", CHST: "+10:00" };
const local = (ms: number, off: string) => `${new Date(ms + (off[0] === "-" ? -1 : 1) * (Number(off.slice(1, 3)) * 60 + Number(off.slice(4))) * MIN).toISOString().slice(0, 19)}${off}`;
/** The first time from `from` on that has this day of the month, hour and minute (UTC). */
const next = (stamp: string, from: number) => { let t = Date.parse(new Date(from).toISOString().slice(0, 10) + "T00:00Z"); while (new Date(t).getUTCDate() !== +stamp.slice(0, 2)) t += 86_400_000; return t + (+stamp.slice(2, 4) * 60 + +stamp.slice(4, 6)) * MIN; };
const inside = (r: number[][], x: number, y: number) => { let odd = false; for (let i = 0; i + 1 < r.length; i++) { const [x1, y1] = r[i] as [number, number], [x2, y2] = r[i + 1] as [number, number]; if (y1 <= y !== y2 <= y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd; } return odd; };
function middle(r: number[][]): [number, number] {
  const xs = r.map((p) => p[0]!), ys = r.map((p) => p[1]!), [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let best: [number, number] = [w, s], far = -1;
  for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) { const x = w + ((e - w) * i) / 20, y = s + ((n - s) * j) / 20; if (!inside(r, x, y)) continue; const d = Math.min(...r.slice(1).map((b, k) => { const a = r[k]!, [dx, dy] = [b[0]! - a[0]!, b[1]! - a[1]!], u = Math.max(0, Math.min(1, ((x - a[0]!) * dx + (y - a[1]!) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0]! - u * dx, y - a[1]! - u * dy); })); if (d > far) [best, far] = [[x, y], d]; }
  return [Math.round(best[0] * 1e4) / 1e4, Math.round(best[1] * 1e4) / 1e4];
}

interface One { at: number; end: number; ring: number[][]; codes: string[]; raw: any; id: string; office: string }
const all: One[] = [], had = new Set<string>();
for (const text of readFileSync(file!, "latin1").split("\u0003")) {
  const lines = text.replace(/[\r\u0001]/g, "").split("\n").map((l) => l.trimEnd()), h = lines.findIndex((l) => /^[A-Z]{4}\d\d [A-Z]{4} \d{6}/.test(l));
  if (h < 0) continue;
  const [, office, stamp] = lines[h]!.split(" ") as [string, string, string], at = next(stamp, Date.parse(`${day}T00:00Z`)), same = lines.slice(h).join(" ").replace(/\s+/g, " ");
  if (had.has(same)) continue;
  had.add(same);
  lines.slice(h + 1).join("\n").split(/^\$\$/m).forEach((part, s) => {
    const m = /^([A-Z]{2}[CZ]\d{3}[A-Z0-9>\n-]*?)(\d{6})-\s*$/m.exec(part);
    if (!m) return;
    const codes: string[] = [];
    let state = "";
    for (const p of m[1]!.replace(/\n/g, "").split("-")) { const c = /^([A-Z]{2}[CZ])?(\d{3})(?:>(\d{3}))?$/.exec(p); if (!c) continue; state = c[1] ?? state; for (let k = +c[2]!; k <= +(c[3] ?? c[2]!); k++) codes.push(`${state[2] === "C" ? "county" : "forecast"}/${state}${String(k).padStart(3, "0")}`); }
    const words = part.slice(m.index + m[0].length), numbers = /^LAT\.\.\.LON([\s\d]+)/m.exec(words)?.[1]?.trim().split(/\s+/).map(Number) ?? [], ring: number[][] = [];
    for (let k = 0; k + 1 < numbers.length; k += 2) ring.push([-(numbers[k + 1]! < 3000 ? 100 + numbers[k + 1]! / 100 : numbers[k + 1]! / 100), numbers[k]! / 100]);
    if (ring.length) ring.push(ring[0]!);
    const zone = OFFSET[/\b\d{3,4} [AP]M ([A-Z]{3,4})\b/.exec(words)?.[1] ?? ""] ?? "+00:00", end = next(m[2]!, at), id = `urn:oid:2.49.0.1.840.0.${all.length.toString(16).padStart(8, "0")}.${String(s + 1).padStart(3, "0")}.1`, sent = local(at, zone), told = words.split(/^&&|^LAT\.\.\.LON/m)[0]!;
    if (end <= at || end - at > 3 * 86_400_000) return;
    const [body, todo] = told.split(/^PRECAUTIONARY\/PREPAREDNESS ACTIONS\.\.\.$/m) as [string, string?], tag = (re: RegExp) => re.exec(words)?.[1]?.trim(), wind = tag(/^MAX WIND GUST\.\.\.(.+)$/m), hail = tag(/^MAX HAIL SIZE\.\.\.(.+)$/m), headline = /^\.\.\.([\s\S]+?)\.\.\.\s*$/m.exec(words)?.[1]?.replace(/\s+/g, " ");
    all.push({ at, end, ring, codes, id, office, raw: { id: `https://api.weather.gov/alerts/${id}`, type: "Feature", geometry: ring.length > 3 ? { type: "Polygon", coordinates: [ring] } : null, properties: {
      id, status: "Actual", messageType: "Alert", event: "Special Weather Statement", sent, effective: sent, onset: sent, expires: local(end, zone), ends: null, severity: "Moderate", urgency: "Expected", certainty: "Observed", senderName: `NWS ${office.slice(1)}`, areaDesc: "", geocode: {}, affectedZones: codes.map((c) => `https://api.weather.gov/zones/${c}`),
      headline: `Special Weather Statement issued by NWS ${office.slice(1)}`, description: body.trim(), instruction: todo?.trim() ?? null, references: [], parameters: { ...(headline && { NWSheadline: [headline] }), ...(wind && { maxWindGust: [wind] }), ...(hail && { maxHailSize: [hail] }) },
    } } });
  });
}
all.sort((a, b) => a.at - b.at);

const rows: any[] = [], wrong: any[] = [];
for (const first of all) {
  now = first.at + 20_000;
  const [lon, lat] = first.ring.length > 3 ? middle(first.ring) : [-100, 40], place = { id: "home", name: "Home", lat, lon }, code = first.codes[0]!;
  const shaped = first.ring.length > 3, covers = (m: One) => (m.ring.length > 3 ? shaped && inside(m.ring, lon, lat) : !shaped && m.codes.includes(code));
  const mine = all.filter((m) => m.at >= first.at && m.at < first.at + LATER && covers(m)), on = (t: number) => mine.filter((m) => m.at <= t && m.end > t);
  const cfgOf = (level: string): any => ({ settings: { enabled: true, level, watchCurrent: false }, places: [place], units: { temp: "F", wind: "mph", distance: "mi" }, lang: "en" });
  const told: ToldAreas = {}, sent: { at: number; text: string; ends: number; id: string }[] = [];
  for (const m of mine) {
    now = m.at + 20_000;
    const read = readMessage(m.raw, now);
    if (isWarning(read.a) || dangerLevel(read.a) > 0) wrong.push([m.id, read.a.event, dangerLevel(read.a), read.a.tags]);
    for (const n of inForce([read]).flatMap((x) => noteNews(told, x, now, true) ?? [])) sent.push({ at: now, text: packNews(n, now), ends: n.ends, id: m.id });
  }
  for (const sleep of SLEEPS) {
    const kept: any = { config: cfgOf("all"), zones: { [zoneKey(place)]: [code.split("/")[1]!] }, zonesAt: first.at }, store = { get: async (k: keyof Kept) => structuredClone(kept[k]), set: async (k: keyof Kept, v: any) => void (kept[k] = structuredClone(v)) } as unknown as Store;
    let screen: Note[] = [];
    const heard: any[] = [], wake = first.at + sleep * MIN;
    const io: TellIO = { now: () => now, serverTime: async () => now, store, alertsAt: async () => readAlerts(on(now).map((m) => m.raw), now).alerts, showing: async () => screen.map((n) => ({ tag: n.data.tag, title: n.title, body: n.body })) };
    for (const s of sent) {
      now = Math.max(s.at, wake);
      if (s.ends <= now) continue;
      const { notes, later } = await notesFor(s.text, io);
      screen = [...screen.filter((x) => !notes.some((n) => n.data.tag === x.data.tag || n.instead?.includes(x.data.tag))), ...notes];
      await later();
      heard.push({ id: s.id, late: Math.round((now - s.at) / MIN), on: on(now).some((m) => m.id === s.id), end: s.ends, notes: notes.map((n) => [n.silent ? "" : "!", n.title, n.body.slice(0, 80), n.data.ends]) });
    }
    rows.push({ id: first.id, shaped, office: first.office, sleep, mine: mine.length, onAtWake: on(wake).map((m) => m.id), heard });
  }
  // A phone that looks for itself, every 15 minutes, with the usual settings and with everything.
  for (const level of ["warnings", "all"]) {
    const kv = new Map<string, string>(), cfg = { ...cfgOf(level), rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
    let sounds = 0;
    const due = new Set<string>();
    for (now = first.at + 7 * MIN; now < first.at + LATER; now += 15 * MIN) {
      const alerts = readAlerts(on(now).map((m) => m.raw), now).alerts;
      on(now).forEach((m) => due.add(m.id));
      await checkWarnings(cfg, { now: () => now, listAt: () => now, fetchAlerts: async () => alerts, kvGet: (k: string) => kv.get(k) ?? null, kvSet: (k: string, v: string) => void kv.set(k, v), notify: async () => (sounds++, true), replace: async () => {} } as unknown as EngineIO);
    }
    rows.push({ id: first.id, look: level, sounds, due: due.size });
  }
}
writeFileSync(out!, JSON.stringify({ rows, wrong, all: all.map((m) => ({ id: m.id, at: m.at, end: m.end, office: m.office, head: m.raw.properties.parameters.NWSheadline?.[0] ?? null, shaped: m.ring.length > 3 })) }));
console.log("statements", all.length);
