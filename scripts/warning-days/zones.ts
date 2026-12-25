/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/** The app's side for what goes by zones: node zones.mjs <folder> <day> <places.json> <from> <to> <out.json>. Every 5 minutes. */
import { readFileSync, writeFileSync } from "node:fs";
import { checkWarnings, type EngineIO } from "../../src/lib/alerting/engine";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { readAlerts } from "../../src/lib/alerts";
import { translator } from "../../src/lib/i18n/core";
import { alertRow, openingState } from "../../src/lib/opening";
import { UNIT_PRESETS } from "../../src/lib/weather/units";
import { messagesOf, ZONE_NAMES } from "./as-api";

const [, , folder, day, placesFile, from, to, out] = process.argv as string[], t = translator("en");
const all = messagesOf(folder!, day!, ZONE_NAMES), places = JSON.parse(readFileSync(placesFile!, "utf8")) as { id: string; zone: string; name: string; lat: number; lon: number; tz: string }[];
const key = (vtec?: string) => /^\/O\.[A-Z]{3}\.(.+?)\.\d{6}T/.exec(vtec ?? "")?.[1] ?? "?", states: any[] = [], notes: any[] = [];
let now = 0;
Date.now = () => now;
for (const p of places) {
  const mine = all.filter((m) => m.raw.properties.geocode.UGC.includes(p.zone)), store = new Map<string, string>();
  let was = "";
  for (now = Date.parse(from!); now <= Date.parse(to!); now += 300_000) {
    const newest = new Map<string, (typeof mine)[number]>();
    for (const m of mine) if (m.at <= now) newest.set(m.event, m);
    const raw = [...newest.values()].filter((m) => m.raw.properties.messageType !== "Cancel" && !(m.end <= now)).map((m) => m.raw);
    const local = readAlerts(raw, now).alerts, say = { t, units: UNIT_PRESETS.imperial, now, timeZone: p.tz } as any;
    const o = openingState({ place: p, local, national: [], country: { at: now, whole: true }, unknown: false, checkedAt: now } as any, say);
    const s = JSON.stringify(o.alerts.map((a) => { const r = alertRow(a, say); return [key(a.vtec), r.name, r.until]; }));
    if (s !== was) states.push([now, p.id, JSON.parse((was = s))]);
    const cfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [p], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
    await checkWarnings(cfg, { now: () => now, fetchAlerts: async () => local, kvGet: (k: string) => store.get(k) ?? null, kvSet: (k: string, v: string) => void store.set(k, v), notify: (n: any) => { notes.push([now, p.id, n.id, n.title, n.body]); return true; }, replace: () => {}, listAt: () => now } as unknown as EngineIO);
  }
}
writeFileSync(out!, JSON.stringify({ states, notes }));
console.log("messages", all.length, "states", states.length, "notifications", notes.length);
