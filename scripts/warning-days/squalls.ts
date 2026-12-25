/* eslint-disable @typescript-eslint/no-explicit-any -- a tool that reads old bulletins, not part of the app */
/**
 * Snow squall warnings on devices asleep: node squalls.mjs <folder with one file a month> <out.json> <month> [<month>…]
 * Through what our server makes of them (noteNews, noteChanges, packNews) and what a browser shows (notesFor), and a phone's own look (checkWarnings).
 */
import { writeFileSync } from "node:fs";
import { checkWarnings, type EngineIO } from "../../src/lib/alerting/engine";
import type { WatchConfig } from "../../src/lib/alerting/types";
import { readAlerts } from "../../src/lib/alerts";
import { notesFor, type Note, type TellIO } from "../../src/lib/push/tell";
import type { Kept, Store } from "../../src/lib/push/store";
import { inForce, noteChanges, noteNews, packNews, readMessage, type StillOn, type ToldAreas } from "../../src/lib/server/push/news";
import { UNIT_PRESETS } from "../../src/lib/weather/units";
import { messagesOf, type Sent } from "./as-api";

const [, , folder, out, ...months] = process.argv as string[];
const MIN = 60_000, SLEEPS = [0, 3, 10, 20, 40, 60, 120], LOOKS = [15, 30, 60];
let now = 0;
Date.now = () => now;
const inside = (r: number[][] | undefined, x: number, y: number) => { let odd = false; for (let i = 0; r && i + 1 < r.length; i++) { const [x1, y1] = r[i] as [number, number], [x2, y2] = r[i + 1] as [number, number]; if (y1 <= y !== y2 <= y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd; } return odd; };
/** A point well inside: of a grid, the one farthest from the line. */
function middle(r: number[][]): [number, number] {
  const xs = r.map((p) => p[0]!), ys = r.map((p) => p[1]!), [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let best: [number, number] = [w, s], far = -1;
  for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) { const x = w + ((e - w) * i) / 20, y = s + ((n - s) * j) / 20; if (!inside(r, x, y)) continue; const d = Math.min(...r.slice(1).map((b, k) => { const a = r[k]!, [dx, dy] = [b[0]! - a[0]!, b[1]! - a[1]!], u = Math.max(0, Math.min(1, ((x - a[0]!) * dx + (y - a[1]!) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0]! - u * dx, y - a[1]! - u * dy); })); if (d > far) [best, far] = [[x, y], d]; }
  return [Math.round(best[0] * 1e4) / 1e4, Math.round(best[1] * 1e4) / 1e4];
}
const ring = (m: Sent) => m.raw.geometry?.coordinates?.[0] as number[][] | undefined;
const rows: any[] = [], looks: any[] = [];
for (const month of months) {
  const events = new Map<string, Sent[]>();
  for (const m of messagesOf(folder!, month)) if (m.event.includes(".SQ.W.")) events.set(m.event, [...(events.get(m.event) ?? []), m]);
  for (const [event, mine] of events) {
    const first = mine[0]!;
    if (first.action !== "NEW" || (ring(first)?.length ?? 0) < 4) continue;
    const [lon, lat] = middle(ring(first)!), place = { id: "home", name: "Home", lat, lon };
    /** What is on at the place at t, by the newest bulletin. */
    const onAt = (t: number) => { const m = mine.filter((x) => x.at <= t).at(-1); return m && m.raw.properties.messageType !== "Cancel" && m.end > t && inside(ring(m), lon, lat) ? m : null; };
    const cfg: any = { settings: { enabled: true, level: "warnings", watchCurrent: false }, places: [place], units: { temp: "F", wind: "mph", distance: "mi" }, lang: "en" };
    // What our server sends, minute by minute.
    const told: ToldAreas = {}, on: StillOn = {}, sent: { at: number; text: string; ends: number }[] = [];
    const last = Math.max(...mine.map((m) => Math.max(m.at, m.end || 0)));
    for (const at of [...new Set(mine.map((m) => m.at))]) {
      now = at + 20_000;
      const read = mine.filter((m) => m.at === at).map((m) => readMessage(m.raw, now)), news = inForce(read).flatMap((m) => noteNews(told, m, now, true) ?? []), changes = noteChanges(on, read, news, told, now);
      for (const n of news) sent.push({ at: now, text: packNews(n, now), ends: n.ends });
      for (const c of changes) sent.push({ at: now, text: packNews(c, now, true), ends: c.ends });
    }
    for (const sleep of SLEEPS) {
      const kept: Partial<Kept> = { config: cfg }, store = { get: async (k: keyof Kept) => structuredClone(kept[k]), set: async (k: keyof Kept, v: any) => void ((kept as any)[k] = structuredClone(v)) } as unknown as Store;
      let screen: Note[] = [], sounds = 0;
      const heard: any[] = [];
      const io: TellIO = { now: () => now, serverTime: async () => now, store, alertsAt: async () => { const m = onAt(now); return m ? readAlerts([m.raw], now).alerts : []; }, showing: async () => screen.map((n) => ({ tag: n.data.tag, title: n.title, body: n.body })) };
      const deliver = async (s: (typeof sent)[number]) => {
        screen = screen.filter((n) => !(n.data.ends && n.data.ends <= now));
        const { notes, later } = await notesFor(s.text, io);
        for (const n of notes) { screen = [...screen.filter((x) => x.data.tag !== n.data.tag && !n.instead?.includes(x.data.tag)), n]; if (!n.silent) sounds++; }
        await later();
        const m = onAt(now);
        heard.push({ after: Math.round((now - first.at) / MIN), late: Math.round((now - s.at) / MIN), on: m ? m.end : null, notes: notes.map((n) => [n.silent ? "" : "!", n.title, n.body.slice(0, 90)]) });
      };
      const wake = first.at + sleep * MIN;
      // Its push service keeps the last one of each warning, and none that has run out.
      const waited = sent.filter((s) => s.at <= wake).at(-1);
      now = wake;
      if (waited && sleep && waited.ends > wake) await deliver(waited);
      for (const s of sent) if (s.at > wake || !sleep) { now = Math.max(s.at, wake); if (s.ends > now) await deliver(s); }
      now = wake;
      rows.push({ event, month, sleep, sounds, heard, onAtWake: !!onAt(wake), got: !!waited && waited.ends > wake, length: Math.round((first.end - first.at) / MIN) });
    }
    for (const every of LOOKS) for (let phase = 0; phase < every; phase += every / 5) {
      const kv = new Map<string, string>();
      let at: number | null = null;
      const wcfg = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [place], rules: [], units: UNIT_PRESETS.imperial, drone: { altitudeM: 0, profileId: "" } } as unknown as WatchConfig;
      for (now = first.at + phase * MIN; now <= last + 5 * MIN; now += every * MIN) {
        const m = onAt(now), alerts = m ? readAlerts([m.raw], now).alerts : [];
        await checkWarnings(wcfg, { now: () => now, listAt: () => now, fetchAlerts: async () => alerts, kvGet: (k: string) => kv.get(k) ?? null, kvSet: (k: string, v: string) => void kv.set(k, v), notify: async () => ((at ??= now), true), replace: async () => {} } as unknown as EngineIO);
      }
      looks.push([event, every, phase, at == null ? null : Math.round((at - first.at) / MIN), Math.round((first.end - first.at) / MIN)]);
    }
  }
}
writeFileSync(out!, JSON.stringify({ rows, looks }));
console.log("warnings", rows.length / SLEEPS.length);
