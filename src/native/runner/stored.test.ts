import vm from "node:vm";
import { buildSync } from "esbuild";
import { describe, expect, it } from "vitest";
import type { StoredForecast } from "../../lib/stored-forecast";

const [file] = buildSync({ entryPoints: ["src/native/runner/background.ts"], bundle: true, write: false, format: "iife", target: "es2019", platform: "neutral", mainFields: ["module", "main"] }).outputFiles;

const NOW = Date.parse("2026-12-24T18:20:00Z");
const DAY0 = Date.parse("2026-12-24T06:00:00Z") / 1000;
const HERE = { id: "current", name: "Here", lat: 41.5, lon: -93.7 };
const HOME = { id: "home", name: "Home", lat: 40.1, lon: -96.1 };

/** Seven days, the afternoons at `high` °C. */
function answer(high: number) {
  const hours = Array.from({ length: 168 }, (_, i) => i);
  const temp = (h: number) => high - Math.abs((h % 24) - 15);
  const days = Array.from({ length: 7 }, (_, i) => i);
  return {
    latitude: 41.5, longitude: -93.7, elevation: 250, timezone: "America/Chicago", utc_offset_seconds: -21_600,
    current: { time: NOW / 1000 - 300, temperature_2m: temp(12), weather_code: 3, is_day: 1 },
    hourly: { time: hours.map((i) => DAY0 + i * 3600), temperature_2m: hours.map(temp), dew_point_2m: hours.map(() => -9), wind_speed_10m: hours.map(() => 5), wind_gusts_10m: hours.map(() => 9), precipitation_probability: hours.map(() => 30), precipitation: hours.map(() => 0), weather_code: hours.map(() => 3) },
    daily: { time: days.map((i) => DAY0 + i * 86_400), temperature_2m_max: days.map(() => high), temperature_2m_min: days.map(() => high - 15), weather_code: days.map(() => 3), precipitation_probability_max: days.map(() => 30), wind_gusts_10m_max: days.map(() => 9) },
  };
}

function start(kv: Map<string, string>, asked: string[], blend: "answers" | "hangs", fast = 0) {
  const on: Record<string, (resolve: () => void, reject: (why: unknown) => void) => void> = {};
  const context = vm.createContext({
    console: { log() {} },
    // Eight seconds of waiting pass at once.
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms / 100),
    clearTimeout,
    now: () => NOW + fast,
    CapacitorKV: { get: (k: string) => ({ value: kv.get(k) ?? null }), set: (k: string, v: string) => void kv.set(k, v) },
    CapacitorNotifications: { schedule() {} },
    addEventListener: (event: string, handler: (typeof on)[string]) => (on[event] = handler),
    fetch: async (url: string) => {
      asked.push(url);
      if (url.includes("api.weather.gov")) return { status: 200, json: async () => ({ features: [], updated: new Date(NOW).toISOString() }) };
      if (url.includes("ncep_nbm_conus")) return blend === "answers" ? { status: 200, json: async () => (url.includes("meta.json") ? { last_run_initialisation_time: NOW / 1000 - 7200 } : answer(12)) } : new Promise(() => {});
      return { status: 200, json: async () => answer(4) };
    },
  });
  vm.runInContext("delete globalThis.Intl; Date.now = now;", context);
  vm.runInContext(file!.text, context);
  return () => new Promise<void>((resolve, reject) => on.check!(resolve, reject));
}
const config = (watchCurrent: boolean) => ({ places: [HERE, HOME], rules: [], settings: { enabled: true, level: "warnings", watchCurrent, briefing: { enabled: true, time: "07:00" } }, units: { temp: "F", wind: "mph" }, drone: {}, lang: "en" });
const stored = (kv: Map<string, string>, key: string) => JSON.parse(kv.get(key) ?? "null") as StoredForecast | null;

describe("what the background script stores for the widgets and the briefing", () => {
  it("is the mixed forecast, the same as the widget's own", async () => {
    const kv = new Map([["config", JSON.stringify(config(true))]]);
    await start(kv, [], "answers")();
    const s = stored(kv, "forecast")!;
    expect(s).toMatchObject({ lat: HERE.lat, lon: HERE.lon, made: "2026-12-24T18:15:00.000Z" });
    const high = s.days[1]!.hiC!;
    expect(high).toBeGreaterThan(6); // the best match alone says 4
    expect((JSON.parse(kv.get("widget")!) as { days: { hiC: number }[] }).days[1]!.hiC).toBe(high);
    expect(kv.has("forecast-home")).toBe(false);
  });

  it("the briefing's place has its own when it's another one, asked for once an hour", async () => {
    const kv = new Map([["config", JSON.stringify(config(false))]]);
    const asked: string[] = [];
    const check = start(kv, asked, "answers");
    await check();
    expect(stored(kv, "forecast-home")).toMatchObject({ lat: HOME.lat, lon: HOME.lon });
    const home = () => asked.filter((u) => u.includes("open-meteo") && u.includes("40.1")).length;
    const once = home();
    expect(once).toBeGreaterThan(0);
    await check();
    expect(home()).toBe(once);
  });

  it("a phone whose clock is half a day fast doesn't take the Blend for an old one", async () => {
    const kv = new Map([["config", JSON.stringify(config(true))]]);
    await start(kv, [], "answers", 12 * 3_600_000)();
    const s = stored(kv, "forecast")!;
    expect(s.days[1]!.hiC).toBeGreaterThan(6);
    // Nor tomorrow for today: it's 12:20 PM on the 24th.
    expect([s.days[0]!.date, s.hours[0]!.time]).toEqual(["2026-12-24", "2026-12-24T18:00:00.000Z"]);
    const right = new Map([["config", kv.get("config")!]]);
    await start(right, [], "answers")();
    expect(s).toEqual(stored(right, "forecast"));
  });

  it("knows how deep in a valley the place lies from the page, and hands it on", async () => {
    const lowOf = async (deep?: number) => {
      const kv = new Map([["config", JSON.stringify(config(true))]]);
      if (deep != null) kv.set("forecast", JSON.stringify({ lat: HERE.lat, lon: HERE.lon, deep }));
      await start(kv, [], "answers")();
      return stored(kv, "forecast")!;
    };
    const [none, valley] = [await lowOf(), await lowOf(1)];
    expect(valley.deep).toBe(1);
    expect(none.deep).toBe(0);
    // The nights in here have a 30% chance of rain and some wind: a little of it.
    expect(valley.days[2]!.loC!).toBeLessThanOrEqual(none.days[2]!.loC!);
  });

  it("a Blend that never answers doesn't hold it up", async () => {
    const kv = new Map([["config", JSON.stringify(config(true))]]);
    await start(kv, [], "hangs")();
    expect(stored(kv, "forecast")!.days[1]!.hiC).toBe(4);
  });
});
