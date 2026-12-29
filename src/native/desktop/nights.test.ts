/**
 * Real nights (lib/alerting/nights-as-read) as the open page tells of them, as the watcher does, and with the page put away
 * and brought back all the time: the same warnings with a sound, in the same words, none twice and none missing.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { checkAsks } from "@/lib/alerting/asks";
import { checkWarnings, type EngineIO } from "@/lib/alerting/engine";
import nights from "@/lib/alerting/nights-as-read.json";
import type { WatchConfig } from "@/lib/alerting/types";
import { ownTime } from "@/lib/feeds/true-time";
import { WATCH_NOTE_KEY, type WatchNote } from "@/lib/native/watch-note";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { around, type Shown } from "./around.testing";

// The page's code looks for a page while it's read.
vi.hoisted(() => {
  const kept = new Map<string, string>();
  const none = () => {};
  Object.assign(globalThis, { window: globalThis, addEventListener: none, removeEventListener: none, localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
});

let script: vm.Script;
const dir = mkdtempSync(path.join(tmpdir(), "watcher-nights-"));
beforeAll(() => {
  const file = path.join(dir, "watch.js");
  execFileSync(process.execPath, ["scripts/build-watcher.mjs", file]);
  script = new vm.Script(readFileSync(file, "utf8"));
}, 60_000);
afterAll(() => rmSync(dir, { recursive: true }));
afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()));

const SITE = "https://storm.test";
const KV = "stormcentral:alerts:kv:";
const MIN = 60_000;
interface Bulletin { sent: string; event: string; vtec: string; events?: object[]; over?: boolean; expires?: string; ends?: string | null; parameters?: object; outline?: [number, number][] }
interface Night { place: { name: string; lat: number; lon: number }; zone: string; from: string; to: string; bulletins: Bulletin[] }
const eventIn = (vtec: string) => vtec.split(".").slice(2, 6).join(".");

/** The weather service's list at a moment. */
function listOf({ bulletins }: Night) {
  const all = bulletins.flatMap((b) => (b.events?.map((e) => ({ ...b, ...e })) ?? [b]) as Bulletin[]);
  return (now: number) => {
    const newest = new Map(all.filter((b) => Date.parse(b.sent) <= now).map((b) => [eventIn(b.vtec), b]));
    const features = [...newest.values()].filter((b) => !b.over && Date.parse(b.ends ?? b.expires!) > now).map((b) => {
      const id = `${eventIn(b.vtec)}-${b.sent}`;
      return { id, type: "Feature", geometry: b.outline ? { type: "Polygon", coordinates: [[...b.outline, b.outline[0]!].map(([lat, lon]) => [lon, lat])] } : null, properties: { ...b, id, effective: b.sent, status: "Actual", messageType: "Alert", severity: "Severe", areaDesc: "", affectedZones: [], references: [], parameters: { ...b.parameters, VTEC: [b.vtec] } } };
    });
    return { type: "FeatureCollection", updated: new Date(now - 5_000).toISOString(), features };
  };
}

type Said = { at: number; what: string; title: string; body: string };
/** `pageFor`, `awayFor`: minutes in turn. */
async function tellAll(night: Night, pageFor: number, awayFor: number): Promise<Said[]> {
  process.env.TZ = night.zone;
  vi.useFakeTimers({ toFake: ["Date"] });
  const [end, list] = [Date.parse(night.to), listOf(night)];
  const place = { id: "home", ...night.place, country: "US" };
  const cfg: WatchConfig = { settings: { enabled: true, level: "warnings", watchCurrent: false, custom: false }, places: [place], rules: [], units: UNIT_PRESETS.imperial, clock: "12", drone: { altitudeM: 0, profileId: "" }, community: null, server: SITE, lang: "en" };
  const note: WatchNote = { v: 1, watch: cfg, canadaLang: "en", lang: "en", appTells: true, follows: false, gauges: { radiusKm: 50, picks: [] }, tray: { place: { ...place, source: "search" } as WatchNote["tray"]["place"], example: false, unit: "F", h24: false, source: "auto", googleKey: "" } };
  const answer = (url: string, now: number) => (url.startsWith("https://api.weather.gov/alerts/active") ? list(now) : null);
  const said: Said[] = [];
  const say = (what: string, { title, body }: Shown, at: number) => said.push({ at, what, title, body });
  const showing = new Map<string, Shown>();
  let kept: Record<string, string> = { [WATCH_NOTE_KEY]: JSON.stringify(note) };
  let now = Date.parse(night.from);

  /** As alert-checks and notify-web in the page. */
  async function page(until: number) {
    vi.stubGlobal("fetch", async (url: string) => {
      const a = answer(String(url), now);
      return a ? new Response(JSON.stringify(a), { headers: { "content-type": "application/json" } }) : Promise.reject(new TypeError("Failed to fetch"));
    });
    const asks = checkAsks({ canadaLang: () => "en" });
    const tag = (id: number) => `stormcentral-${id}`;
    const io: EngineIO = {
      now: () => now,
      ...asks.engine,
      kvGet: (k) => kept[KV + k] ?? null,
      kvSet: (k, v) => void (kept[KV + k] = v),
      notify: (n) => {
        const shown = { tag: tag(n.id), title: n.title, body: n.body, at: now };
        say(showing.has(shown.tag) ? "now" : n.silent ? "silent" : "SOUND", shown, now);
        showing.set(shown.tag, shown);
        return true;
      },
      replace: (id, n, at) => {
        const mine = showing.get(tag(id));
        const listAt = at ? ownTime((n ? asks.changedAt : asks.listAt)(at)) : Infinity;
        if (!mine) return true;
        if (n) {
          if (!(mine.at >= listAt) && (mine.title !== n.title || mine.body !== n.body)) void io.notify({ ...n, id, silent: true });
        } else if (mine.at < listAt) {
          say("gone", mine, now);
          showing.delete(mine.tag);
        } else return false;
        return true;
      },
      listAt: asks.listAt,
    };
    for (; now < until; now += 61_000) {
      vi.setSystemTime(now);
      await checkWarnings(cfg, io);
    }
  }
  while (now < end) {
    if (pageFor) await page(Math.min(end, now + pageFor * MIN));
    if (now >= end || !awayFor) continue;
    const away = around(script, answer, kept, { site: SITE, at: now, showing, said: say });
    expect(away.began).toBe(true);
    await away.pass(Math.min(end - now, awayFor * MIN));
    expect(away.broken).toEqual([]);
    now = away.now();
    kept = Object.fromEntries(Object.entries(away.kept).filter((e): e is [string, string] => e[1] != null));
  }
  return said;
}
/** With a sound, in order; two of the same minute by their words. */
const sounds = (said: Said[]) => said.filter((s) => s.what === "SOUND").map((s) => `${s.title} | ${s.body}`).sort();

/** All five take two minutes: ALL_NIGHTS=1 for those of several days (.github/workflows/off-electron.yml does). */
const short = ["Joplin", "Mayfield"];
it.each((Object.keys(nights) as (keyof typeof nights)[]).filter((n) => process.env.ALL_NIGHTS || short.includes(n)))("%s", async (name) => {
  const night = nights[name] as unknown as Night;
  const page = await tellAll(night, 1e6, 0);
  expect(sounds(page).length).toBeGreaterThan(1);
  const watcher = await tellAll(night, 0, 1e6);
  expect(sounds(watcher)).toEqual(sounds(page));
  const times = (said: Said[]) => said.filter((s) => s.what === "SOUND").map((s) => s.at).sort((a, b) => a - b);
  times(watcher).forEach((at, i) => expect(Math.abs(at - times(page)[i]!)).toBeLessThan(3 * MIN));
  // Away and back every few minutes, all night.
  const both = await tellAll(night, 7, 11);
  expect(sounds(both)).toEqual(sounds(page));
  // What's on the screen in the end, and what went, doesn't depend on who told it.
  const gone = (said: Said[]) => said.filter((s) => s.what === "gone").map((s) => s.title).sort();
  expect(gone(watcher)).toEqual(gone(page));
  expect(gone(both)).toEqual(gone(page));
}, 240_000);
