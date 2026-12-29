import { readFileSync } from "node:fs";
import vm from "node:vm";
import { buildSync } from "esbuild";
import { describe, expect, it } from "vitest";
import { readAlerts } from "../../lib/alerts";
import stories from "../../lib/alerting/warning-checks.json";

interface Story {
  name: string;
  level?: string;
  noted?: { ends: object; levels: object };
  messages: Record<string, { event: string }>;
  called?: Record<string, string>;
  checks: { at: string; places: Record<string, string[]>; tells: Record<string, string[]> }[];
}

// As scripts/build-native.mjs builds it.
const [file] = buildSync({ entryPoints: ["src/native/runner/background.ts"], bundle: true, write: false, format: "iife", target: "es2019", platform: "neutral", mainFields: ["module", "main"] }).outputFiles;

/** The built runner in an engine with the language alone and what Capacitor adds: no DOM, Intl, URL or AbortSignal. */
function start(kv: Map<string, string>, features: (url: string) => object[] | undefined, told: (title: string) => void, now: () => number, updated?: string, forecast?: object, answer?: (url: string) => object | undefined) {
  const on: Record<string, (resolve: () => void, reject: (why: unknown) => void) => void> = {};
  const context = vm.createContext({
    console: { log() {} },
    setTimeout,
    clearTimeout,
    now,
    CapacitorKV: { get: (k: string) => ({ value: kv.get(k) ?? null }), set: (k: string, v: string) => void kv.set(k, v) },
    CapacitorNotifications: { schedule: (list: { title: string }[]) => list.forEach((n) => told(n.title)) },
    addEventListener: (event: string, handler: (typeof on)[string]) => (on[event] = handler),
    fetch: async (url: string) => answer?.(url) ?? (url.includes("api.weather.gov") ? { status: 200, json: async () => ({ features: features(url), updated }) } : forecast ? { status: 200, json: async () => forecast } : { status: 503 }),
  });
  vm.runInContext("delete globalThis.Intl; Date.now = now;", context);
  vm.runInContext(file!.text, context);
  return () => new Promise<void>((resolve, reject) => on.check!(resolve, reject));
}

describe("the Android background runner", () => {
  it("ends by clearing the error its engine makes up while reading it", () => {
    // Only the plugin's own engine does that: scripts/runner-engine/check.sh runs it, on GitHub.
    expect(readFileSync("scripts/build-runner.mjs", "utf8")).toContain("appendFileSync(file, CLEARS);");
  });

  it.each([...stories.real, ...stories.made] as unknown as Story[])("starts and checks warnings: $name", async ({ messages, checks, called = {}, level = "warnings", noted }) => {
    let now = 0;
    let listed: Record<string, string[]> = {};
    const told: string[] = [];
    const expected: string[] = [];
    const config = { places: [{ id: "home", name: "Home", lat: 40.1, lon: -96.1 }, { id: "cabin", name: "Cabin", lat: 45.2, lon: -94.5 }], rules: [], settings: { enabled: true, level }, units: { temp: "F", wind: "mph" }, drone: {}, lang: "en" };
    const kv = new Map([["config", JSON.stringify(config)]]);
    if (noted) kv.set("seen-alerts", JSON.stringify(noted.ends)).set("seen-alert-levels", JSON.stringify(noted.levels));
    const check = start(kv, (url) => (listed[url.includes("point=40.1") ? "home" : "cabin"] ?? []).map((m) => ({ geometry: null, properties: messages[m] })), (title) => told.push(`${now} ${title}`), () => now);
    for (const { at, places, tells } of checks) {
      listed = places;
      for (const later of [0, 60_000]) {
        now = Date.parse(at) + later;
        await check();
      }
      for (const [id, name] of [["home", "Home"], ["cabin", "Cabin"]] as const) expected.push(...(tells[id] ?? []).map((m) => `${Date.parse(at)} ${called[m] ?? messages[m]!.event}: ${name}`));
    }
    expect(told).toEqual(expected);
  });

  const NOW = Date.parse("2026-05-20T21:00:00Z");
  const HOME = { places: [{ id: "home", name: "Home", lat: 40.1, lon: -96.1 }], rules: [], settings: { enabled: true, level: "warnings" }, units: { temp: "F", wind: "mph" }, drone: {}, lang: "en" };
  const tornado = { geometry: null, properties: { id: "a", event: "Tornado Warning", messageType: "Alert", sent: "2026-05-20T21:00:00Z", expires: "2026-05-20T21:45:00Z", ends: "2026-05-20T21:45:00Z", parameters: { VTEC: ["/O.NEW.KOAX.TO.W.0029.260520T2100Z-260520T2145Z/"] } } };

  it("tells about a warning that's in effect on a phone whose clock is far ahead", async () => {
    for (const ahead of [0, 1, 3, 24]) {
      const told: string[] = [];
      const kv = new Map([["config", JSON.stringify(HOME)], ["widget", JSON.stringify({ place: { name: "Home", lat: 40.1, lon: -96.1 }, unit: "F", now: null, alert: null })]]);
      const check = start(kv, () => [tornado], (title) => told.push(title), () => NOW + ahead * 3_600_000, "2026-05-20T20:58:00Z");
      await check();
      await check();
      expect(told, `${ahead} hours ahead`).toEqual(["Tornado Warning: Home"]);
      // And on the widget, which works out by the phone's clock whether it's over.
      const { alert } = JSON.parse(kv.get("widget")!) as { alert: { event: string; until: string; fast?: number } };
      expect(alert.event).toBe("Tornado Warning");
      expect(Date.parse(alert.until)).toBeGreaterThan(NOW + ahead * 3_600_000 - (alert.fast ?? 0));
    }
  });

  it("notes on the widget when the warnings were last known in full, and asks for them once a check", async () => {
    let now = NOW;
    let answer: () => object = () => ({ status: 200, json: async () => ({ features: [] }) });
    let asked = 0;
    const kv = new Map([["config", JSON.stringify(HOME)], ["widget", JSON.stringify({ place: { name: "Home", lat: 40.1, lon: -96.1 }, unit: "F", now: null, alert: null })]]);
    const check = start(kv, () => [], () => {}, () => now, undefined, undefined, (url) => (url.includes("api.weather.gov/alerts") ? (asked++, answer()) : undefined));
    const next = async (a: () => object) => {
      answer = a;
      asked = 0;
      await check();
      now += 15 * 60_000;
      return (JSON.parse(kv.get("widget")!) as { warnings?: object | null }).warnings;
    };
    const at = new Date(NOW).toISOString();
    expect(await next(answer)).toEqual({ at });
    expect(asked).toBe(1);
    // One in it that nobody can read, and no answer: it was known then, and isn't now.
    expect(await next(() => ({ status: 200, json: async () => ({ features: [{ geometry: null, properties: { id: "x" } }] }) }))).toEqual({ at, unsure: true });
    expect(await next(() => ({ status: 503 }))).toEqual({ at, unsure: true });
    expect(await next(() => ({ status: 200, json: async () => ({ features: [] }) }))).toEqual({ at: new Date(NOW + 45 * 60_000).toISOString() });
    // It warns nobody there.
    expect(await next(() => ({ status: 400 }))).toBeNull();
  });

  it("asks our server while the weather service doesn't answer, and says on the widget whether that's all", async () => {
    let now = NOW;
    const urls: string[] = [];
    let ours: object = { status: 503 };
    let nws: object = { status: 502 };
    const kv = new Map([["config", JSON.stringify({ ...HOME, server: "https://example.org/" })], ["native-last-run", "1"], ["widget", JSON.stringify({ place: { name: "Home", lat: 40.1, lon: -96.1 }, unit: "F", now: null, alert: null })]]);
    const check = start(kv, () => [], () => {}, () => now, undefined, undefined, (url) => (url.includes("api.weather.gov/alerts") ? nws : url.includes("/api/alerts") ? (urls.push(url), ours) : undefined));
    const next = async (n: object, o: object) => {
      [nws, ours] = [n, o];
      urls.length = 0;
      await check();
      now += 10 * 60_000;
      const { alert, warnings } = JSON.parse(kv.get("widget")!) as { alert: { event: string } | null; warnings: object };
      return [alert?.event ?? null, warnings];
    };
    const list = (body: object) => ({ status: 200, json: async () => body });
    const at = new Date(NOW).toISOString();
    expect(await next(list({ features: [] }), { status: 503 })).toEqual([null, { at }]);
    expect(urls).toEqual([]);
    const { alerts } = readAlerts([tornado], NOW);
    // Neither knows, then ours knows of one and that there may be more, then of none for sure to be all.
    expect(await next({ status: 502 }, { status: 503 })).toEqual([null, { at, unsure: true }]);
    expect(await next({ status: 502 }, list({ alerts, updated: at, partial: true }))).toEqual(["Tornado Warning", { at, unsure: true }]);
    expect(urls).toEqual(["https://example.org/api/alerts?lat=40.100&lon=-96.100"]);
    expect(await next({ status: 502 }, list({ alerts: [], updated: at, partial: true }))).toEqual(["Tornado Warning", { at, unsure: true }]);
    expect(await next({ status: 502 }, list({ alerts: [], updated: at, covered: false }))).toEqual(["Tornado Warning", { at, unsure: true }]);
    // Whole.
    expect(await next({ status: 502 }, list({ alerts: [], updated: at }))).toEqual([null, { at: new Date(NOW + 50 * 60_000).toISOString() }]);
  });

  it("holds a custom alert back while the alarm for tornado warnings rings, since its sound would end it", async () => {
    const hours = Array.from({ length: 48 }, (_, i) => NOW / 1000 + i * 3600);
    const day = [NOW / 1000 - 16 * 3600, NOW / 1000 + 8 * 3600];
    const forecast = {
      latitude: 40.1,
      longitude: -96.1,
      utc_offset_seconds: -18_000,
      timezone: "America/Chicago",
      current: { time: NOW / 1000, temperature_2m: 31, weather_code: 3 },
      hourly: { time: hours, temperature_2m: hours.map(() => 31), weather_code: hours.map(() => 3) },
      daily: { time: day, temperature_2m_max: [32, 32], temperature_2m_min: [20, 20], weather_code: [3, 3], sunrise: day, sunset: day },
    };
    const rule = { id: "hot", placeId: "home", metric: "temp", op: "above", value: 25, hours: 12, enabled: true };
    let now = NOW;
    const told: string[] = [];
    const kv = new Map([["config", JSON.stringify({ ...HOME, rules: [rule] })], ["native-last-run", "1"]]);
    const check = start(kv, () => [], (title) => told.push(title), () => now, undefined, forecast);
    // As Android writes it: text, by the phone's own clock.
    kv.set("night-until", String(NOW + 300_000));
    await check();
    expect(told).toEqual([]);
    now += 15 * 60_000;
    await check();
    expect(told).toHaveLength(1);
    // One left over from another clock holds nothing back for long.
    kv.delete("fired-rules");
    kv.set("night-until", String(now + 86_400_000));
    await check();
    expect(told).toHaveLength(2);
  });

  it("calls nobody out to fly in Canada under a warning of Canada's, nor anywhere when nobody can say", async () => {
    const hours = Array.from({ length: 48 }, (_, i) => NOW / 1000 + i * 3600);
    const day = [NOW / 1000 - 16 * 3600, NOW / 1000 + 8 * 3600];
    const calm = Object.fromEntries(["wind_speed_10m", "wind_speed_80m", "wind_speed_120m", "wind_speed_180m", "wind_direction_10m", "wind_direction_80m", "wind_direction_120m", "wind_direction_180m"].map((k) => [k, hours.map(() => 2)]));
    const forecast = { latitude: 50.45, longitude: -104.6, utc_offset_seconds: -21_600, timezone: "America/Regina", current: { time: NOW / 1000, temperature_2m: 20, weather_code: 0 }, hourly: { time: hours, temperature_2m: hours.map(() => 20), weather_code: hours.map(() => 0), ...calm }, daily: { time: day, temperature_2m_max: [22, 22], temperature_2m_min: [10, 10], weather_code: [0, 0], sunrise: day, sunset: day } };
    const rule = { id: "calm", placeId: "home", metric: "uavWind", op: "below", value: 6, hours: 6, enabled: true };
    const warning = { id: "c", event: "Tornado Warning", source: "eccc", severity: "Extreme", headline: null, description: "", tags: [], rank: 100, hazards: {}, sent: "2026-05-20T20:50:00Z", expires: "2026-05-20T22:00:00Z", ends: null, geometry: null };
    const asked: string[] = [];
    const run = async (canada: { status: number; json?: object }, server: string | null = "https://app.example.com/", lat = 50.45, nws?: object[]) => {
      asked.length = 0;
      const told: string[] = [];
      const kv = new Map([["config", JSON.stringify({ ...HOME, server, drone: { altitudeM: 120, profileId: "" }, places: [{ id: "home", name: "Regina", lat, lon: -104.6 }], rules: [rule] })], ["native-last-run", "1"]]);
      await start(kv, () => [], (title) => told.push(title), () => NOW, undefined, forecast, (url) => {
        if (url.includes("api.weather.gov")) return nws ? { status: 200, json: async () => ({ features: nws }) } : { status: 400 };
        if (!url.includes("/api/canada-alerts")) return undefined;
        asked.push(url);
        return { status: canada.status, json: async () => canada.json };
      })();
      return told.length;
    };
    expect(await run({ status: 200, json: { alerts: [warning] } })).toBe(0);
    expect(asked).toEqual(["https://app.example.com/api/canada-alerts?lat=50.450&lon=-104.600&lang=en"]);
    expect(await run({ status: 200, json: { alerts: [] } })).toBe(1);
    // It may lack one, doesn't answer, has no list, or there's no server to ask.
    expect(await run({ status: 200, json: { alerts: [], partial: true } })).toBe(0);
    for (const status of [409, 502, 503]) expect(await run({ status })).toBe(0);
    expect(await run({ status: 200, json: {} })).toBe(0);
    expect(await run({ status: 200, json: { alerts: [] } }, null)).toBe(0);
    // Where neither warns, nobody is asked to wait.
    expect(await run({ status: 400 })).toBe(1);
    expect(await run({ status: 503 }, null, 10)).toBe(1);
    // The weather service's own list, and one with a message nobody can read.
    expect(await run({ status: 503 }, null, 40, [])).toBe(1);
    expect(await run({ status: 503 }, null, 40, [{ geometry: null, properties: { id: "x" } }])).toBe(0);
  });

  it.each([
    ["warnings are on", { enabled: true, watchCurrent: true }, "Home"],
    ["they were turned off", { enabled: false, watchCurrent: true }, "Troy"],
    ["one's own town isn't watched", { enabled: true, watchCurrent: false }, "Troy"],
  ])("leaves the town on the widget that the page put there: %s", async (_, settings, town) => {
    const config = { ...HOME, places: [{ ...HOME.places[0], id: "current" }], settings: { ...HOME.settings, ...settings } };
    const kv = new Map([["config", JSON.stringify(config)], ["widget", JSON.stringify({ place: { name: "Troy", lat: 36.4, lon: -95.9 }, unit: "F", now: null, alert: null })]]);
    await start(kv, (url) => (url.includes("point=36.4") ? [tornado] : []), () => {}, () => NOW)();
    const { place, alert } = JSON.parse(kv.get("widget")!) as { place: { name: string }; alert: { event: string } | null };
    expect([place.name, alert?.event]).toEqual([town, town === "Troy" ? "Tornado Warning" : undefined]);
  });

  it("leaves the town that the page put there while it asked, too", async () => {
    const widget = (name: string, lat: number) => JSON.stringify({ place: { name, lat, lon: -95.9 }, unit: "F", now: null, alert: null });
    const kv = new Map([["config", JSON.stringify({ ...HOME, settings: { ...HOME.settings, enabled: false } })], ["widget", widget("Troy", 36.4)]]);
    await start(kv, (url) => (url.includes("point=36.4") && kv.set("widget", widget("Lima", 38.2)), []), () => {}, () => NOW)();
    expect(kv.get("widget")).toBe(widget("Lima", 38.2));
  });

  it("doesn't take away what Android put on the widget while it asked", async () => {
    const widget = (alert: object | null) => JSON.stringify({ place: { name: "Home", lat: 40.1, lon: -96.1 }, unit: "F", now: null, alert });
    const put = { event: "Tornado Warning", until: "2026-05-20T21:45:00Z", rank: 120, id: "KOAX.TO.W.0029", at: NOW + 2_000 };
    for (const meanwhile of [true, false]) {
      let now = NOW;
      const kv = new Map([["config", JSON.stringify(HOME)], ["widget", widget(meanwhile ? null : { ...put, at: NOW - 600_000 })]]);
      // The list is from before the warning, and the answer takes five seconds.
      const answer = async () => {
        if (meanwhile) kv.set("widget", widget(put));
        now = NOW + 5_000;
        return { features: [], updated: new Date(NOW - 60_000).toISOString() };
      };
      await start(kv, () => [], () => {}, () => now, undefined, undefined, (url) => (url.includes("api.weather.gov/alerts") ? { status: 200, json: answer } : undefined))();
      expect(JSON.parse(kv.get("widget")!).alert).toEqual(meanwhile ? put : null);
    }
  });

  it.each([["Kansas", 40.1, -96.1], ["Toronto", 43.65, -79.38]])("keeps the last Blend for three hours when the next one doesn't come: %s", async (name, lat, lon) => {
    let now = NOW;
    let blend = true;
    const raw = (temp: number) => {
      const from = Math.floor(NOW / 86_400_000) * 86_400 - 86_400;
      const time = Array.from({ length: 24 * 6 }, (_, i) => from + i * 3600);
      const all = (v: number) => time.map(() => v);
      const days = Array.from({ length: 6 }, (_, i) => from + i * 86_400);
      return {
        latitude: lat, longitude: lon, elevation: 100, timezone: "GMT", utc_offset_seconds: 0, current: { time: now / 1000, temperature_2m: 20, wind_speed_10m: 3, wind_gusts_10m: 5, weather_code: 1 },
        hourly: { time, temperature_2m: all(temp), dew_point_2m: all(5), apparent_temperature: all(temp), wind_speed_10m: all(3), wind_gusts_10m: all(5), precipitation_probability: all(0), precipitation: all(0), weather_code: all(1) },
        daily: { time: days, temperature_2m_max: days.map(() => temp), temperature_2m_min: days.map(() => temp), weather_code: days.map(() => 1) },
      };
    };
    const place = { id: "home", name, lat, lon };
    const kv = new Map([["config", JSON.stringify({ ...HOME, places: [place] })], ["widget", JSON.stringify({ place, unit: "F", now: null, alert: null })]]);
    const check = start(kv, () => [], () => {}, () => now, undefined, undefined, (url) =>
      !url.includes("open-meteo.com") ? undefined : url.includes("meta.json") ? { status: 200, json: async () => ({ last_run_initialisation_time: now / 1000 - 3600 }) } : url.includes("ncep_nbm_conus") ? (blend ? { status: 200, json: async () => raw(10) } : { status: 503 }) : { status: 200, json: async () => raw(20) });
    /** What the widget says of the day after tomorrow. */
    const says = async () => {
      await check();
      return JSON.stringify((JSON.parse(kv.get("widget")!) as { days: unknown[] }).days[2]);
    };
    const mixed = await says();
    blend = false;
    now += 2 * 3_600_000;
    expect(await says()).toBe(mixed);
    // Past three hours it's the best match alone.
    now += 1.5 * 3_600_000;
    expect(await says()).not.toBe(mixed);
  });

  it("takes an answer without a list as none", async () => {
    const alert = { event: "Tornado Warning", until: "2026-05-20T21:45:00Z" };
    for (const answer of [undefined, []]) {
      const kv = new Map([["config", JSON.stringify(HOME)], ["widget", JSON.stringify({ place: { name: "Home", lat: 40.1, lon: -96.1 }, unit: "F", now: null, alert })]]);
      await start(kv, () => answer, () => {}, () => NOW)();
      expect(JSON.parse(kv.get("widget")!).alert).toEqual(answer ? null : alert);
    }
  });
});
