/** The watcher as it's built, in an engine that has the language and `Host` and nothing else, as in the desktop app. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { around } from "./around.testing";
import { temperatureIcon } from "./icon";
import type { WatchConfig } from "@/lib/alerting/types";
import { WATCH_NOTE_KEY, type WatchNote } from "@/lib/native/watch-note";

let script: vm.Script;
const app = (answer: (url: string, now: number) => unknown, saved: Record<string, string>, refuses = () => false) => around(script, answer, saved, { site: SITE, refuses });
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
  v: 1, appTells: true, follows: false,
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
  it("asks for every place each minute, not only for the one in the tray, and no more often than that", async () => {
    let out = false;
    const n = structuredClone(note());
    n.watch!.places.push({ id: "far", name: "Tulsa, OK", lat: 36.154, lon: -95.993, country: "US" } as WatchConfig["places"][0]);
    const far = (url: string) => url.startsWith("https://api.weather.gov/alerts/active?") && url.includes("point=36.15");
    const a = app((url, now) => (far(url) ? list(now, ...(out ? [tornado()] : [])) : isPoint(url) ? list(now) : null), saved(n));
    await a.pass(10 * MIN);
    expect(a.urls.filter(far).length).toBeGreaterThanOrEqual(9);
    expect(a.urls.filter(far).length).toBeLessThanOrEqual(11);
    expect(a.urls.filter(isPoint).length).toBeLessThanOrEqual(11);
    out = true;
    await a.pass(MIN + 5_000);
    expect(a.told).toHaveLength(1);
  });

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

  it("after ten minutes without a network tells at once what came meanwhile", async () => {
    let network = true;
    let out = false;
    const a = app((url, now) => (network && isPoint(url) ? list(now, ...(out ? [tornado()] : [])) : null), saved(note()));
    await a.pass(3 * MIN);
    network = false;
    out = true;
    await a.pass(10 * MIN);
    expect(a.told).toEqual([]);
    expect(a.broken).toEqual([]);
    network = true;
    await a.pass(35_000);
    expect(a.told).toHaveLength(1);
  });

  it("goes on when the clock is set, forward or back", async () => {
    for (const jump of [3 * 3_600_000, -3 * 3_600_000]) {
      let issued = 0;
      let off = 0;
      const a = app((url, now) => (isPoint(url) ? list(now - off, ...(issued ? [tornado(issued)] : [])) : null), saved(note()));
      await a.pass(3 * MIN);
      a.sleep(jump);
      off = jump;
      await a.pass(10_000);
      issued = a.now() - off - MIN;
      await a.pass(MIN + 10_000);
      expect(a.told, `${jump}`).toHaveLength(1);
      await a.pass(10 * MIN);
      expect(a.told).toHaveLength(1);
    }
  });

  it("asks for Canada's where the weather service doesn't warn", async () => {
    const n = structuredClone(note());
    Object.assign(n.watch!.places[0]!, { name: "Winnipeg", lat: 49.8951, lon: -97.1384, country: "CA" });
    Object.assign(n.tray.place, { name: "Winnipeg", lat: 49.8951, lon: -97.1384, country: "CA" });
    const alert = (now: number) => ({ id: "ca-1", event: "Tornado Warning", severity: "Extreme", certainty: "Observed", urgency: "Immediate", headline: "Tornado Warning", description: "A tornado.", instruction: "Take cover now.", areaDesc: "Winnipeg", sender: "ECCC", sent: new Date(now - MIN).toISOString(), effective: new Date(now - MIN).toISOString(), onset: null, expires: new Date(ISSUED + 60 * MIN).toISOString(), ends: null, tags: [], rank: 90, color: "#f00", geometry: null, zones: [], source: "eccc", references: [] });
    const a = app((url, now) => (url.startsWith("https://api.weather.gov/alerts") ? [400, "{}"] : url.includes("/api/canada-alerts?") ? { alerts: [alert(ISSUED)], updated: new Date(now).toISOString() } : null), saved(n));
    await a.pass(5 * MIN);
    expect(a.told).toHaveLength(1);
    expect(a.told[0]!.title).toMatch(/Winnipeg/);
    expect(a.broken).toEqual([]);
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

  it("doesn't take a warning for told that Windows refused, and tells it once it may", async () => {
    let refuses = true;
    const a = app((url, now) => (isPoint(url) ? list(now, tornado()) : null), saved(note()), () => refuses);
    await a.pass(3 * MIN);
    expect(a.told.length).toBeGreaterThan(1);
    expect(a.kept["stormcentral:alerts:kv:seen-alerts"]).toBe("{}");
    refuses = false;
    const before = a.told.length;
    await a.pass(10 * MIN);
    expect(a.told.length).toBe(before + 1);
  });

  it("goes with the computer: the new place is asked for at once, by its own name, and the old one no more", async () => {
    const n = note({ watchCurrent: true });
    n.follows = true;
    n.watch!.places = [{ ...HOME, id: "current" }];
    n.tray.place = { ...HOME, source: "gps" };
    // An app that can't look keeps the page.
    expect(app(() => null, saved(n)).began).toBe(false);
    const there = (url: string) => url.startsWith("https://api.weather.gov/alerts/active?") && url.includes("point=36.15");
    const a = around(script, (url, now) => (there(url) ? list(now, tornado()) : isPoint(url) ? list(now) : url.startsWith(`${SITE}/api/places/names?`) ? { towns: [["Tulsa", "OK", [[0, 0, 2048, 0, 0, 2048, -2048, 0]]]], counties: [], waters: [], near: [] } : null), saved(n), { site: SITE, follows: true });
    expect(a.began).toBe(true);
    await a.pass(3 * MIN);
    a.moved(35.225, -97.44);
    await a.pass(MIN);
    expect(a.urls.some(there)).toBe(false);
    a.moved(36.15398, -95.99277);
    await a.pass(10_000);
    expect(a.told.map((t) => t.title)).toEqual([expect.stringMatching(/^Tornado Warning: Tulsa/)]);
    expect(a.tray.at(-1)?.badge).toBe("red");
    const before = a.urls.filter(isPoint).length;
    await a.pass(3 * MIN);
    expect(a.urls.filter(isPoint).length).toBe(before);
    expect(a.told).toHaveLength(1);
    expect(a.broken).toEqual([]);
  });

  it("leaves the icon as the page had it until it knows whether there's a warning", async () => {
    let answers = false;
    const forecast = (now: number) => ({ latitude: 35.22, longitude: -97.44, utc_offset_seconds: -21_600, timezone: "America/Chicago", current: { time: Math.floor(now / 1000), temperature_2m: 12, weather_code: 0 }, hourly: { time: [Math.floor(now / 1000)] }, daily: { time: [Math.floor(now / 1000)] } });
    const a = app((url, now) => (isPoint(url) ? (answers ? list(now, tornado()) : [503, "{}"]) : url.includes("open-meteo") ? forecast(now) : null), saved(note()));
    await a.pass(2 * MIN);
    expect(a.tray).toEqual([]);
    answers = true;
    await a.pass(MIN);
    expect(a.tray.length).toBeGreaterThan(0);
    expect(a.tray.every((t) => t.badge === "red")).toBe(true);
  });

  it("isn't for a page that left no note", () => {
    expect(app(() => null, {}).began).toBe(false);
  });
});
