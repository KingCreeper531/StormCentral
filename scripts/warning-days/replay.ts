/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports -- a tool that reads old bulletins, not part of the app */
/**
 * Runs a day's bulletins through the app's own functions, minute by minute, and writes down what they said.
 *   node replay.mjs <folder> <day> <places.json> <from> <to> <out.json> [part] [of so many parts]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { checkWarnings, type EngineIO } from "../../src/lib/alerting/engine";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { readAlerts } from "../../src/lib/alerts";
import { translator } from "../../src/lib/i18n/core";
import { openingState } from "../../src/lib/opening";
import { forgetEnded, inForce, isWarning, noteNews, readMessage, type ToldAreas } from "../../src/lib/server/push/news";
import { UNIT_PRESETS } from "../../src/lib/weather/units";
import { inEffectOn, messagesOf } from "./as-api";

const [, , folder, day, placesFile, from, to, outFile, part = "0", of = "1"] = process.argv as string[];
const all = messagesOf(folder!, day!), places = (JSON.parse(readFileSync(placesFile!, "utf8")) as { id: string; name: string; lat: number; lon: number; tz: string }[]).filter((_, i) => i % +of === +part);
const MIN = 60_000, t = translator("en"), key = (vtec?: string) => /^\/O\.[A-Z]{3}\.(.+?)\.\d{6}T/.exec(vtec ?? "")?.[1] ?? "?";
let now = 0;
const realNow = Date.now.bind(Date);
Date.now = () => now;
/** Whether the weather service would give this message for a point: by its own rule, apart from the app's. */
const holds = (raw: any, lat: number, lon: number) => { const r = raw.geometry?.coordinates?.[0] as number[][] | undefined; if (!r) return false; let odd = false; for (let i = 0; i + 1 < r.length; i++) { const [x1, y1] = r[i] as [number, number], [x2, y2] = r[i + 1] as [number, number]; if (y1 <= lat !== y2 <= lat && lon < x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd; } return odd; };

const kv = new Map<string, Map<string, string>>(), list: any[] = [], states: any[] = [], notes: any[] = [], push: any[] = [], was = new Map<string, string>(), told: ToldAreas = {};
const cost = { list: 0, places: 0, most: 0 };
let seen = 0;
for (now = Date.parse(from!); now <= Date.parse(to!); now += MIN) {
  const raw = inEffectOn(all, now), t0 = performance.now(), { alerts, unread } = readAlerts(raw, now);
  cost.list += performance.now() - t0; cost.most = Math.max(cost.most, raw.length);
  list.push([now, alerts.map((a) => [key(a.vtec), Date.parse(a.ends!), a.tags, a.geometry ? (a.geometry.coordinates[0] as number[][]).length : 0]), unread.length]);
  // The phones' watcher: every message that came, cancellations too. Asked every 5 seconds, so here each minute's together.
  const fresh = all.slice(seen).filter((m) => m.at <= now); seen += fresh.length;
  const back = all.filter((m) => m.at <= now && m.at > now - 15 * MIN).map((m) => readMessage(m.raw, now));
  for (const m of inForce(back).filter((x) => isWarning(x.a)).sort((a, b) => Date.parse(a.a.sent) - Date.parse(b.a.sent))) { const n = noteNews(told, m, now); if (n) push.push([now, n.event, n.why, n.level, m.named, m.a.tags]); }
  forgetEnded(told, now);
  const t1 = performance.now();
  for (const p of places) {
    const own = raw.filter((r) => holds(r, p.lat, p.lon));
    if (!own.length && !was.get(p.id)) continue;
    const local = readAlerts(own, now).alerts, say = { t, units: UNIT_PRESETS.imperial, now, timeZone: p.tz } as any;
    const o = openingState({ place: p, local, national: alerts, country: { at: now, whole: true }, unknown: false, checkedAt: now } as any, say);
    const s = JSON.stringify([o.kind, o.warning?.name ?? null, o.warning?.until ?? null, o.warning?.inside ?? null, o.alerts.map((a) => key(a.vtec)), o.warning?.threat ?? null, o.noWarnings?.title ?? null]);
    if (s !== was.get(p.id)) states.push([now, p.id, ...JSON.parse(s)]);
    const store = kv.get(p.id) ?? new Map<string, string>(); kv.set(p.id, store);
    was.set(p.id, own.length ? s : "");
    const cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [{ id: p.id, name: p.name, lat: p.lat, lon: p.lon }], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
    const io = { now: () => now, fetchAlerts: async () => local, kvGet: (k: string) => store.get(k) ?? null, kvSet: (k: string, v: string) => void store.set(k, v), notify: (n: any) => { notes.push([now, p.id, n.id, n.title, n.body]); return true; }, replace: () => {}, listAt: () => now } as unknown as EngineIO;
    await checkWarnings(cfg, io);
  }
  cost.places += performance.now() - t1;
}
void realNow;
writeFileSync(outFile!, JSON.stringify({ list, states, notes, push, messages: all.map((m) => [m.at, m.event, m.action, m.end]) }));
console.log("messages", all.length, "minutes", list.length, "most at once", cost.most, "states", states.length, "notifications", notes.length, "push news", push.length, "| list ms a minute", (cost.list / list.length).toFixed(1), "places s", (cost.places / 1000).toFixed(0));
