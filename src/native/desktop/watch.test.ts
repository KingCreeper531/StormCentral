/** The watcher as it's built, in an engine that has the language and `Host` and nothing else, as in the desktop app (shell/watch). */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { temperatureIcon } from "./icon";
import { WATCH_NOTE_KEY, type WatchNote } from "@/lib/native/watch-note";

let script: vm.Script;
const dir = mkdtempSync(path.join(tmpdir(), "watcher-"));
beforeAll(() => {
  const file = path.join(dir, "watch.js");
  execFileSync(process.execPath, ["scripts/build-watcher.mjs", file]);
  script = new vm.Script(readFileSync(file, "utf8"));
}, 60_000);
afterAll(() => rmSync(dir, { recursive: true }));

const SITE = "https://storm.test";
const MIN = 60_000;
const HOME = { id: "home", name: "Norman, OK", lat: 35.2226, lon: -97.4395, country: "US" };
const note = (more: Partial<NonNullable<WatchNote["watch"]>["settings"]> = {}, lang: "en" | "es" = "en"): WatchNote => ({
  v: 1,
  watch: { settings: { enabled: true, level: "warnings", watchCurrent: false, ...more }, places: [HOME], rules: [], units: { temp: "F", wind: "mph", distance: "mi", precip: "in" }, drone: { altitudeM: 100, profileId: "x" }, community: null, server: SITE, lang },
  canadaLang: "en",
  tray: { place: { ...HOME, source: "search" } as WatchNote["tray"]["place"], example: false, unit: "F", h24: false, source: "auto", googleKey: "" },
  lang,
  gauges: { radiusKm: 50, picks: [] },
});
/** As the weather service gives one out. */
const ISSUED = Date.UTC(2026, 11, 28, 22, 10);
const tornado = (now = ISSUED, more: object = {}) => ({
  id: "urn:oid:2.49.0.1.840.0.test.001.1",
  type: "Feature",
  geometry: { type: "Polygon", coordinates: [[[-97.6, 35.1], [-97.3, 35.1], [-97.3, 35.4], [-97.6, 35.4], [-97.6, 35.1]]] },
  properties: {
    id: "urn:oid:2.49.0.1.840.0.test.001.1", areaDesc: "Cleveland, OK", event: "Tornado Warning", severity: "Extreme", certainty: "Observed", urgency: "Immediate", status: "Actual", messageType: "Alert",
    sent: new Date(now - MIN).toISOString(), effective: new Date(now - MIN).toISOString(), onset: new Date(now - MIN).toISOString(), expires: new Date(now + 40 * MIN).toISOString(), ends: new Date(now + 40 * MIN).toISOString(),
    headline: "Tornado Warning", description: "At 4:10 PM, a tornado was located near Norman.", instruction: "Take cover now.", senderName: "NWS Norman OK", affectedZones: [], references: [],
    parameters: { VTEC: ["/O.NEW.KOUN.TO.W.0012.261228T2210Z-261228T2250Z/"], tornadoDetection: ["OBSERVED"] }, ...more,
  },
});

/** The app around it: time stands still but for `pass`. */
function app(answer: (url: string, now: number) => unknown, saved: Record<string, string>) {
  let now = Date.UTC(2026, 11, 28, 22, 11);
  const told: { title: string; body: string; tag: string; silent: boolean; stays: boolean }[] = [];
  const seen = { told, urls: [] as string[], kept: { ...saved } as Record<string, string | null>, tray: [] as { tooltip: string; badge?: string; iconDataUrl?: string }[], closed: [] as string[], log: [] as string[], broken: [] as string[] };
  const showing = new Map<string, object>();
  const waiting: [number, unknown, number][] = [];
  const context = vm.createContext({
    host: {
      ask: (id: number, url: string) => {
        seen.urls.push(url);
        waiting.push([id, answer(url, now), now + 400]);
      },
      drop: () => {},
      keep: (k: string, v: string | null) => void (seen.kept[k] = v),
      notify: (n: string) => {
        const said = JSON.parse(n) as (typeof told)[0];
        told.push(said);
        showing.set(said.tag, { tag: said.tag, title: said.title, body: said.body, at: now });
        return true;
      },
      close: (tag: string) => (seen.closed.push(tag), showing.delete(tag)),
      showing: () => JSON.stringify([...showing.values()]),
      tray: (w: string) => seen.tray.push(JSON.parse(w)),
      log: (l: string) => seen.log.push(l),
      even: () => now,
      broken: (why: string) => seen.broken.push(why),
    },
    clock: () => now,
  });
  // Its clock is ours. (The language's own Date otherwise.)
  vm.runInContext("Date = class extends Date { constructor(...a) { super(...(a.length ? a : [clock()])); } static now() { return clock(); } };", context);
  script.runInContext(context);
  const began = context.start(SITE, JSON.stringify(saved)) as boolean;
  async function pass(ms: number) {
    const until = now + ms;
    for (;;) {
      for (let quiet = 0; quiet < 25; quiet++) {
        await Promise.resolve();
        for (const [id, a, due] of waiting.splice(0)) {
          // It takes a moment, as everywhere: a round that comes just as often as answers are kept would get the old one.
          if (due > now) {
            waiting.push([id, a, due]);
            continue;
          }
          quiet = 0;
          const [status, body] = Array.isArray(a) ? a : a == null ? [null, ""] : [200, a];
          context.answered(id, status, JSON.stringify([["content-type", "application/json"]]), typeof body === "string" ? body : JSON.stringify(body));
        }
        await new Promise((r) => setImmediate(r));
      }
      const wait = context.turn() as number;
      if (now >= until) return;
      now = Math.min(until, now + Math.max(1, wait), ...waiting.map(([, , due]) => Math.max(now + 1, due)));
    }
  }
  return { ...seen, began, pass, sleep: (ms: number) => void (now += ms), now: () => now };
}
const list = (now: number, ...features: unknown[]) => ({ type: "FeatureCollection", features, updated: new Date(now - 30_000).toISOString() });
const saved = (n: WatchNote) => ({ [WATCH_NOTE_KEY]: JSON.stringify(n) });
const isPoint = (url: string) => url.startsWith("https://api.weather.gov/alerts/active?") && url.includes("point=35.22");

describe("the icon in the tray", () => {
  it("is a picture a browser can read, with the digits in it", async () => {
    const sharp = (await import("sharp")).default;
    for (const [label, badge] of [["7", null], ["76", null], ["-14", "orange"], ["104", "red"]] as const) {
      const url = temperatureIcon(label, badge);
      const { data, info } = await sharp(Buffer.from(url.slice(url.indexOf(",") + 1), "base64")).raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height, info.channels]).toEqual([32, 32, 4]);
      const at = (x: number, y: number) => [...data.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
      expect(at(0, 0)[3]).toBe(0);
      expect([...Array(1024).keys()].filter((i) => data[i * 4]! > 240 && data[i * 4 + 1]! > 240 && data[i * 4 + 3] === 255).length).toBeGreaterThan(50);
      if (badge) expect(at(25, 7)).toEqual(badge === "red" ? [255, 59, 48, 255] : [255, 159, 10, 255]);
    }
  });
});

describe("the desktop app's watcher", () => {
  it("tells of a new warning within a minute, once, in the page's words, and notes it for the page", async () => {
    let out = false;
    const a = app((url, now) => (isPoint(url) ? list(now, ...(out ? [tornado()] : [])) : null), saved(note()));
    expect(a.began).toBe(true);
    expect(a.broken).toEqual([]);
    await a.pass(5 * MIN);
    expect(a.told).toEqual([]);
    out = true;
    await a.pass(MIN + 5_000);
    expect(a.told).toHaveLength(1);
    expect(a.told[0]).toMatchObject({ silent: false, stays: true });
    expect(a.told[0]!.title).toMatch(/Tornado Warning.*Norman, OK|Norman, OK.*Tornado/);
    await a.pass(10 * MIN);
    expect(a.told).toHaveLength(1);
    expect(Object.keys(a.kept).filter((k) => k.startsWith("stormcentral:alerts:kv:seen-alerts"))).toHaveLength(1);
    expect(a.tray.at(-1)).toMatchObject({ badge: "red" });
    // Put away again later, or started anew, it knows what it told.
    const again = app((url, now) => (isPoint(url) ? list(now, tornado()) : null), a.kept as Record<string, string>);
    await again.pass(5 * MIN);
    expect(again.told).toEqual([]);
  });

  it("asks again every minute, never twice for the same answer", async () => {
    const a = app((url, now) => (isPoint(url) ? list(now) : null), saved(note()));
    await a.pass(10 * MIN);
    expect(a.urls.filter(isPoint).length).toBeGreaterThanOrEqual(10);
  });

  it("in Spanish too", async () => {
    const a = app((url, now) => (isPoint(url) ? list(now, tornado()) : null), saved(note({}, "es")));
    await a.pass(5_000);
    expect(a.told[0]!.title).toMatch(/tornado/i);
    expect(a.told[0]!.title).not.toMatch(/Warning/);
  });

  it("asks our server when the weather service refuses, and again soon when nobody answers", async () => {
    let ours = false;
    const a = app((url, now) => (isPoint(url) ? [503, "{}"] : ours && url.startsWith(`${SITE}/api/alerts?`) ? { alerts: [], updated: new Date(now).toISOString() } : null), saved(note()));
    await a.pass(3 * MIN);
    expect(a.urls.some((u) => u.startsWith(`${SITE}/api/alerts?lat=35.22`))).toBe(true);
    expect(a.log.some((l) => /not every place/.test(l))).toBe(true);
    ours = true;
    await a.pass(35_000);
    expect(a.log.at(-1)).toBe("looked for warnings");
  });

  it("looks at once after the computer slept", async () => {
    const a = app((url, now) => (isPoint(url) ? list(now) : null), saved(note()));
    await a.pass(MIN / 2);
    const before = a.urls.filter(isPoint).length;
    a.sleep(8 * 3_600_000);
    await a.pass(5_000);
    expect(a.urls.filter(isPoint).length).toBeGreaterThan(before);
  });

  it("looks for nothing with notifications off, but keeps the icon", async () => {
    const a = app((url, now) => (isPoint(url) ? list(now, tornado()) : null), saved({ ...note(), watch: null }));
    await a.pass(3 * MIN);
    expect(a.told).toEqual([]);
    expect(a.tray.at(-1)?.badge).toBe("red");
  });

  it("asks for nothing that only a browser has", async () => {
    const { Linter } = await import("eslint");
    const has = "host window console fetch localStorage setTimeout setInterval clearTimeout clearInterval AbortController AbortSignal URL URLSearchParams DOMException performance turn answered start".split(" ");
    const missing = new Linter().verify(readFileSync(path.join(dir, "watch.js"), "utf8"), [{ languageOptions: { ecmaVersion: 2022, sourceType: "script", globals: Object.fromEntries(has.map((k) => [k, "readonly"])) }, rules: { "no-undef": "error" } }]);
    // Each of these was looked at: only read after a look whether it (or the page) is there, or for the hazard map.
    expect([...new Set(missing.map((m) => /'(.+)' is not defined/.exec(m.message)?.[1] ?? m.message))].sort()).toEqual(["MutationObserver", "TextDecoder", "btoa", "crypto", "document", "location"]);
  });

  it("isn't for a page that left no note", () => {
    expect(app(() => null, {}).began).toBe(false);
  });
});
