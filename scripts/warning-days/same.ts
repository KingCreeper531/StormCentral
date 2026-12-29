/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/**
 * Whether everything names the same warning first, minute by minute at each place: the page's top (the bar on every other
 * page goes by the very same one), the widget, what was told by notification, and the voice, which also says what is over.
 *   node same.mjs <folder> <day> <places.json> <from> <to> <out.json> [part] [of so many parts]
 * The lists it saw are written out too, for Android's own code (Same.java).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { checkWarnings, type EngineIO } from "../../src/lib/alerting/engine";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { widgetSnapshot } from "../../src/lib/alerting/widget";
import { readAlerts } from "../../src/lib/alerts";
import { announceLonger, announceOver, type Held } from "../../src/lib/calm-words";
import { translator } from "../../src/lib/i18n/core";
import { openingState } from "../../src/lib/opening";
import { announceNew, type Said } from "../../src/lib/opening-tracks";
import { UNIT_PRESETS } from "../../src/lib/weather/units";
import { inEffectOn, messagesOf } from "./as-api";

const [, , folder, day, placesFile, from, to, outFile, part = "0", of = "1"] = process.argv as string[];
const all = messagesOf(folder!, day!), t = translator("en"), MIN = 60_000;
const places = (JSON.parse(readFileSync(placesFile!, "utf8")) as { id: string; name: string; lat: number; lon: number; tz: string }[]).filter((_, i) => i % +of === +part);
const key = (vtec?: string) => /^\/O\.[A-Z]{3}\.(.+?)\.\d{6}T/.exec(vtec ?? "")?.[1] ?? "?";
const holds = (raw: any, lat: number, lon: number) => { const r = raw.geometry?.coordinates?.[0] as number[][] | undefined; if (!r) return false; let odd = false; for (let i = 0; i + 1 < r.length; i++) { const [x1, y1] = r[i] as [number, number], [x2, y2] = r[i + 1] as [number, number]; if (y1 <= lat !== y2 <= lat && lon < x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd; } return odd; };
let now = 0;
Date.now = () => now;
const faults: any[] = [], voice: any[] = [], cases: any[] = [], count = { minutes: 0, warned: 0, told: 0 };
const kept = new Map<string, { kv: Map<string, string>; said: Said; held: Held; told: Set<string>; was: string; busy: boolean }>();
for (now = Date.parse(from!); now <= Date.parse(to!); now += MIN) {
  const raw = inEffectOn(all, now), national = readAlerts(raw, now).alerts;
  count.minutes++;
  for (const p of places) {
    const own = raw.filter((r) => holds(r, p.lat, p.lon));
    const k = kept.get(p.id) ?? { kv: new Map(), said: { ends: {}, levels: {} }, held: new Map(), told: new Set(), was: "", busy: false };
    kept.set(p.id, k);
    if (!own.length && !k.busy) continue;
    k.busy = own.length > 0;
    const local = readAlerts(own, now).alerts, place = { name: p.name, lat: p.lat, lon: p.lon }, say = { t, units: UNIT_PRESETS.imperial, now, timeZone: p.tz } as any;
    const o = openingState({ place, local, national, country: { at: now, whole: true }, unknown: false, checkedAt: now } as any, say);
    const w = o.warning, top = w ? key(w.alert.vtec) : null, widget = widgetSnapshot({ id: p.id, ...place } as any, "F", null, local, now).alert as any;
    if (w) count.warned++;
    const at = [now, p.id];
    // The page's top and the widget: the widget has one also where nothing leads the page (a flood).
    if (w && widget?.id !== top) faults.push(["widget", ...at, top, w.name, widget?.id, widget?.event]);
    if (own.length && !local.length) faults.push(["lost", ...at]);
    const cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [{ id: p.id, ...place }], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
    await checkWarnings(cfg, { now: () => now, fetchAlerts: async () => local, kvGet: (x: string) => k.kv.get(x) ?? null, kvSet: (x: string, v: string) => void k.kv.set(x, v), notify: (n: any) => { count.told++; k.told.add(n.title.split(": ")[0]); return true; }, replace: () => {}, listAt: () => now } as unknown as EngineIO);
    if (w && ![...k.told].some((n) => n === w.name)) faults.push(["not told", ...at, top, w.name, [...k.told]]);
    const news = announceNew(o.alerts, k.said, place, say), longer = announceLonger(o.alerts, k.said, place, say), over = announceOver(o.alerts, { nws: { at: now, whole: true } }, k.held, k.said, place, say);
    if (news || over) voice.push([...at, news, longer, over, o.alerts.map((a) => [a.event, key(a.vtec), a.tags])]);
    if (over) for (const kind of new Set(o.alerts.map((a) => a.event))) if (over.includes(kind) && /no longer|over/i.test(over)) faults.push(["said to be over", ...at, kind, over]);
    const s = JSON.stringify([own.map((r) => r.properties.id), top, widget?.id]);
    if (own.length && s !== k.was) cases.push({ now, lat: p.lat, lon: p.lon, place: p.id, listed: own.map((r) => r.properties), top, name: w?.name ?? null, widget: widget && { id: widget.id, event: widget.event, rank: widget.rank } });
    k.was = s;
  }
}
writeFileSync(outFile!, JSON.stringify({ faults, voice, cases }));
console.log(JSON.stringify(count), "faults", faults.length, "voice", voice.length, "cases", cases.length);
