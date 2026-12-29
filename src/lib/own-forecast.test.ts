import { afterEach, describe, expect, it, vi } from "vitest";
import type { Forecast } from "./api/forecast-shape";
import { ownServes, ownStandsIn, ownUrl, readOwn, STAND_IN_OLDEST_MS } from "./own-forecast";

const NOW = Date.UTC(2026, 11, 24, 15);
const HOUR = 3_600_000;
const URL = "https://own.example";

function ours(ageH = 3, hours = 48): Forecast {
  const time = Array.from({ length: hours }, (_, i) => NOW / 1000 + i * 3600);
  return { source: "own", run: NOW - ageH * HOUR, lat: 40, lon: -90, timezone: "America/Chicago", hourly: { time, temp: time.map(() => 5) }, daily: { time: [time[0]] } } as unknown as Forecast;
}

describe("when our own forecast is asked for", () => {
  it("never without an address", () => {
    expect(ownServes("own", 40, -90, "", true)).toBe(false);
  });
  it("only for who chose it, until it's everybody's", () => {
    expect(ownServes("own", 40, -90, URL, false)).toBe(true);
    expect(ownServes("auto", 40, -90, URL, false)).toBe(false);
    expect(ownServes(null, 40, -90, URL, false)).toBe(false);
    expect(ownServes("auto", 40, -90, URL, true)).toBe(true);
    expect(ownServes(null, 40, -90, URL, true)).toBe(true);
    expect(ownServes("ecmwf", 40, -90, URL, true)).toBe(false);
  });
  it("not outside the 48 states", () => {
    for (const [lat, lon] of [[61.2, -149.9], [21.3, -157.9], [51.5, 0], [43.7, -79.4]] as const) expect(ownServes("own", lat, lon, URL, true)).toBe(false);
  });
  it("without more of the place than it needs", () => {
    expect(ownUrl(40.123456, -90.98765, `${URL}/forecast`)).toBe("https://own.example/forecast?lat=40.123&lon=-90.988");
  });
});

describe("what counts as an answer", () => {
  it("is a recent run that covers the next day", () => {
    expect(readOwn(ours(), NOW).source).toBe("own");
    expect(() => readOwn(ours(11), NOW)).toThrow("too old");
    // Older ones are still good enough to stand in.
    expect(readOwn(ours(11), NOW, STAND_IN_OLDEST_MS).source).toBe("own");
    expect(() => readOwn(ours(3, 20), NOW)).toThrow("gaps");
    expect(() => readOwn({ ...ours(), daily: { time: [] } }, NOW)).toThrow("no days");
    expect(() => readOwn(ours(-1), NOW)).toThrow("future");
    expect(() => readOwn({ error: "No recent run" }, NOW)).toThrow("Not a forecast");
    expect(() => readOwn(null, NOW)).toThrow("Not a forecast");
  });
});

describe("the page", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.useRealTimers();
  });
  async function load(own: () => Promise<Response>) {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST", URL);
    vi.useFakeTimers({ now: NOW });
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      asked.push(url);
      if (url.startsWith(URL)) return own();
      const time = ours().hourly.time;
      const body = { latitude: 40, longitude: -90, timezone: "America/Chicago", utc_offset_seconds: -21600, hourly: { time, temperature_2m: time.map(() => 1) }, daily: { time: [time[0]] } };
      return Promise.resolve(Response.json(url.includes("ncep_nbm") ? { hourly: { time: [] }, daily: { time: [] } } : body));
    });
    const { loadForecast } = await import("./forecast-load");
    const f = loadForecast(40, -90, "own", "");
    await vi.advanceTimersByTimeAsync(4_000);
    return { f: await f, asked };
  }
  it("shows ours, and asks nobody else", async () => {
    const { f, asked } = await load(() => Promise.resolve(Response.json(ours())));
    expect(f.source).toBe("own");
    expect(asked.every((u) => u.startsWith(URL))).toBe(true);
  });
  it("shows Open-Meteo, and says so, when ours fails, is too old or doesn't answer", async () => {
    for (const own of [() => Promise.reject(new TypeError("no connection")), () => Promise.resolve(Response.json({ error: "No recent run" }, { status: 503 })), () => Promise.resolve(Response.json(ours(20))), () => new Promise<Response>(() => {})]) {
      const { f } = await load(own);
      expect(f.source).toBeUndefined();
      expect(f.hourly.temp[0]).toBe(1);
      expect(f.notice).toContain("Storm Central");
      vi.unstubAllGlobals();
      vi.resetModules();
      vi.useRealTimers();
    }
  });

  /** Open-Meteo refuses (its day is used up); what does the page show, and whom does it ask? */
  async function refused(own: () => Promise<Response>, use: string) {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST", URL);
    vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", use);
    vi.useFakeTimers({ now: NOW });
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      asked.push(new globalThis.URL(url, "http://here").host);
      if (url.startsWith(URL)) return own();
      return Promise.resolve(Response.json({ reason: "Daily API request limit exceeded." }, { status: 429 }));
    });
    const { loadForecast } = await import("./forecast-load");
    // Read from the disk before the clock runs: it stands still for a file that is on its way, and 15 s are over at once.
    await import("./nws-stand-in");
    const f = loadForecast(40, -90, "auto", "").then((v) => v, (err: Error) => err);
    await vi.advanceTimersByTimeAsync(15_000);
    const result = await f;
    vi.unstubAllGlobals();
    vi.useRealTimers();
    return { result, asked };
  }
  it("shows ours when Open-Meteo refuses, before the Weather Service, and says so", async () => {
    const { result, asked } = await refused(() => Promise.resolve(Response.json(ours(3))), "stand-in");
    expect(result).toMatchObject({ source: "own", notice: "Open-Meteo isn't answering right now, so this is Storm Central's own forecast." });
    const old = await refused(() => Promise.resolve(Response.json(ours(12))), "stand-in");
    expect(old.result).toMatchObject({ notice: expect.stringMatching(/own forecast, made from data of Wed 9:00\sPM/) });
    expect(asked).not.toContain("api.weather.gov");
  });
  it("asks its own server when no other address is named, and nothing without the setting", async () => {
    for (const [use, url] of [["stand-in", "/api/own-forecast"], ["", ""]] as const) {
      vi.resetModules();
      vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST", "");
      vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", use);
      expect((await import("./own-forecast")).OWN_URL).toBe(url);
    }
  });
  it("asks the Weather Service when ours is too old as well, and only it when a build doesn't want ours", async () => {
    expect((await refused(() => Promise.resolve(Response.json(ours(40))), "stand-in")).asked).toContain("api.weather.gov");
    const off = await refused(() => Promise.resolve(Response.json(ours())), "");
    expect(off.asked).toContain("api.weather.gov");
    expect(off.asked).not.toContain("own.example");
    expect(ownStandsIn(51.5, 0, true)).toBe(false);
  });
});
