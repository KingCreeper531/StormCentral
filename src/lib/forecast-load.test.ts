import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { setClock } from "./feeds/true-time";
import { keyTag, OTHER_MS } from "./forecast-code";
import { AGAIN_MS, BLEND_WAIT_MS, firstAnswer, loadForecast } from "./forecast-load";

/** An Open-Meteo forecast body with 48 hourly temperatures (or nulls). */
function body(withTemps: boolean) {
  const now = Math.floor(Date.now() / 3_600_000) * 3600;
  const time = Array.from({ length: 48 }, (_, i) => now + i * 3600);
  return {
    latitude: 35.2,
    longitude: -97.4,
    elevation: 350,
    timezone: "America/Chicago",
    utc_offset_seconds: -18000,
    current: { time: now, temperature_2m: 20 },
    hourly: { time, temperature_2m: time.map(() => (withTemps ? 20 : null)) },
    daily: { time: [now], temperature_2m_max: [25] },
  };
}

function mockFetch(handler: (url: string) => { status?: number; json: unknown }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const r = handler(String(url));
      return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
    }),
  );
}

/**
 * The page waits half a second for some of its code and five for the rest, and a busy machine takes longer: so the clock
 * stands still unless a test moves it, also for how long a request may take, and the code is there before each test
 * (some load everything anew).
 */
beforeEach(async () => {
  await Promise.all([import("./valley"), import("./us-mix"), import("./nws-forecast"), import("./nws-grid"), import("./google-weather"), import("./canada-forecast"), import("./us-outline-exact")]);
  vi.useFakeTimers();
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new DOMException("Too long", "TimeoutError")), ms);
    return stop.signal;
  });
});
afterEach(async () => {
  // What a test left hanging runs out with it. The note about the Blend's run is shared: the next test would wait for it.
  await vi.advanceTimersByTimeAsync(20_000);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The two answers of api.weather.gov for a place: its grid square, then a day and a half of temperatures. */
function nws(url: string) {
  const from = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString().slice(0, 19);
  return url.includes("/points/")
    ? { json: { properties: { forecastGridData: "https://api.weather.gov/gridpoints/OUN/1,2", timeZone: "America/Chicago" } } }
    : { json: { properties: { temperature: { values: [{ validTime: `${from}+00:00/PT36H`, value: 11 }] } } } };
}

describe("when Open-Meteo doesn't answer", () => {
  const stands = "Open-Meteo isn't answering right now, so this is the National Weather Service's forecast.";

  it("the National Weather Service stands in, and says so", async () => {
    mockFetch((url) => (url.includes("weather.gov") ? nws(url) : { status: 429, json: { reason: "Hourly API request limit exceeded." } }));
    const f = await loadForecast(35.2, -97.4, "auto", "");
    expect(f).toMatchObject({ source: "nws", notice: stands, timezone: "America/Chicago" });
    expect(f.current.temp).toBe(11);
  });

  it("also with another model chosen", async () => {
    mockFetch((url) => (url.includes("weather.gov") ? nws(url) : { status: 503, json: {} }));
    expect(await loadForecast(35.2, -97.4, "ecmwf", "")).toMatchObject({ source: "nws", notice: stands });
  });

  it("and when it only hangs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        url.includes("weather.gov")
          ? Promise.resolve(new Response(JSON.stringify(nws(url).json)))
          : new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError")))),
      ),
    );
    const f = loadForecast(35.2, -97.4, "auto", "");
    await vi.advanceTimersByTimeAsync(OTHER_MS + 10);
    expect((await f).source).toBe("nws");
  });

  /** Loads everything anew, with the code that reads the service's answer coming (or not) as told. */
  async function withCode(code: () => Promise<object>) {
    vi.resetModules();
    let begin = () => {};
    const begun = new Promise<void>((r) => (begin = r));
    const asked = vi.fn(() => (begin(), code()));
    vi.doMock("./nws-grid", asked);
    // A stand-in that comes in after its test is kept as the next test's, whose own is then never asked for, and
    // `dynamicImportSettled` alone doesn't know of one that is still being looked up.
    onTestFinished(async () => {
      await Promise.allSettled(asked.mock.results.map((r) => r.value));
      await vi.dynamicImportSettled();
      vi.doUnmock("./nws-grid");
      vi.resetModules();
      // It's only gone with the next import, and others beside that one don't wait for it.
      await import("./in-time");
    });
    return { asked, begun, ...(await import("./forecast-load")), ...(await import("./nws-forecast")) };
  }
  const real = () => vi.importActual<object>("./nws-grid");

  it("the code that reads its answer is asked for once Open-Meteo is slow, before the service is", async () => {
    const { asked, begun, loadForecast: load } = await withCode(real);
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const stop = new AbortController();
    void load(35.2, -97.4, "gfs", "", stop.signal).catch(() => {});
    void load(35.2, -97.4, "auto", "", stop.signal).catch(() => {});
    await vi.advanceTimersByTimeAsync(AGAIN_MS - 10);
    expect(asked).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    await begun;
    expect(asked).toHaveBeenCalledTimes(1);
    stop.abort();
  });

  it("fetched in a quiet moment, it's there when Open-Meteo and our own server are both gone", async () => {
    let served = true;
    const { asked, loadForecast: load, nwsReady } = await withCode(() => (served ? real() : Promise.reject(new Error("no server"))));
    expect(await nwsReady()).toBe(true);
    served = false;
    mockFetch((url) => (url.includes("weather.gov") ? nws(url) : { status: 503, json: {} }));
    expect(await load(35.2, -97.4, "auto", "")).toMatchObject({ source: "nws", notice: stands });
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("a file that never comes doesn't hold the page up for good", async () => {
    let come: (code: object) => void = () => {};
    const late = new Promise<object>((r) => (come = r));
    const { begun, loadForecast: load } = await withCode(() => late);
    onTestFinished(() => come({}));
    mockFetch((url) => (url.includes("weather.gov") ? nws(url) : { status: 503, json: { reason: "Too busy" } }));
    const told = load(35.2, -97.4, "auto", "").then(() => "a forecast", (e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await told).toContain("Too busy");
    await begun;
  });

  it("isn't asked while Open-Meteo answers", async () => {
    const urls: string[] = [];
    mockFetch((url) => (urls.push(url), { json: body(true) }));
    expect((await loadForecast(35.2, -97.4, "auto", "")).source).toBeUndefined();
    expect(urls.some((u) => u.includes("weather.gov"))).toBe(false);
  });

  it("with neither, the error is Open-Meteo's", async () => {
    mockFetch((url) => (url.includes("weather.gov") ? { status: 404, json: {} } : { status: 429, json: { reason: "Hourly API request limit exceeded." } }));
    await expect(loadForecast(48.86, 2.35, "auto", "")).rejects.toThrow(/Hourly API request limit/);
  });

  it("a cancelled load asks nobody else", async () => {
    const urls: string[] = [];
    const stop = new AbortController();
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (urls.push(url), new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError")))))));
    const f = loadForecast(35.2, -97.4, "auto", "", stop.signal);
    stop.abort();
    await expect(f).rejects.toThrow();
    expect(urls.some((u) => u.includes("weather.gov"))).toBe(false);
  });
});

describe("at Canada's border, when Open-Meteo refuses", () => {
  /** Whose forecast a place gets: `us`, how the National Weather Service answers. Canada's list is asked for, but its answer here is of no use. */
  const who = async (lat: number, lon: number, us: "answers" | "doesn't cover it" | "is down") => {
    const asked: string[] = [];
    mockFetch((url) => {
      asked.push(new URL(url).hostname);
      if (url.includes("weather.gov") && us === "answers") return nws(url);
      return { status: url.includes("open-meteo") ? 429 : us === "is down" ? 503 : 404, json: { reason: "Too many requests" } };
    });
    const source = await loadForecast(lat, lon, "auto", "").then((f) => f.source, () => null);
    return source ?? (asked.includes("api.weather.gc.ca") ? "Canada asked" : "nobody");
  };
  it("a town in Canada gets Canada's, and one in the US never does", async () => {
    expect(await who(42.3, -83.02, "doesn't cover it")).toBe("Canada asked"); // Windsor
    expect(await who(42.33, -83.05, "answers")).toBe("nws"); // Detroit
    expect(await who(42.33, -83.05, "is down")).toBe("nobody");
    expect(await who(48.985, -123.07, "answers")).toBe("nws"); // Point Roberts
    expect(await who(48.985, -123.07, "is down")).toBe("nobody");
    expect(await who(49.02, -123.07, "doesn't cover it")).toBe("Canada asked"); // Tsawwassen
    expect(await who(55.91, -130.02, "answers")).toBe("nws"); // Hyder
  });
  it("the outline that knows Detroit from Windsor is waited for, but not for good", async () => {
    const asks = async (outline: () => Promise<object>, [lat, lon]: readonly [number, number]) => {
      vi.resetModules();
      vi.doMock("./us-outline-exact", outline);
      onTestFinished(async () => {
        vi.doUnmock("./us-outline-exact");
        vi.resetModules();
        await import("./in-time");
      });
      const { loadForecast: load } = await import("./forecast-load");
      const asked: string[] = [];
      mockFetch((url) => (asked.push(new URL(url).hostname), { status: url.includes("weather.gc.ca") ? 404 : 503, json: {} }));
      const done = load(lat, lon, "auto", "").catch(() => {});
      await vi.advanceTimersByTimeAsync(1_000);
      return { done, canada: () => asked.includes("api.weather.gc.ca") };
    };
    const [detroit, windsor] = [[42.33, -83.05], [42.3, -83.02]] as const;
    for (const [place, canada] of [[detroit, false], [windsor, true]] as const) {
      let come: (code: object) => void = () => {};
      const file = new Promise<object>((r) => (come = r));
      const a = await asks(() => file, place);
      expect(a.canada()).toBe(false);
      come(await vi.importActual<object>("./us-outline-exact"));
      await a.done;
      expect(a.canada()).toBe(canada);
    }
    const never = await asks(() => new Promise(() => {}), windsor);
    // However long the code takes to come: without an end to the waiting this never ends.
    while (!never.canada()) await vi.advanceTimersByTimeAsync(100);
  });
  it("Hyder has its neighbour's two miles off, by name, when the National Weather Service is down", async () => {
    expect(await who(55.91, -130.02, "is down")).toBe("Canada asked");
  });
});

describe("the public store outside the US", () => {
  const delhi = [28.57, 77.12] as const;
  const asks = async (on: boolean, [lat, lon]: readonly [number, number], store: { status?: number; json: unknown } = { json: { at: Date.now(), forecast: body(true) } }) => {
    vi.stubEnv("NEXT_PUBLIC_STORE_FORECAST", on ? "on" : "");
    vi.resetModules();
    onTestFinished(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });
    await Promise.all([import("./valley"), import("./us-mix"), import("./nws-forecast"), import("./nws-grid"), import("./store-forecast"), import("./us-outline-exact")]);
    const { loadForecast: load } = await import("./forecast-load");
    const asked: string[] = [];
    mockFetch((url) => {
      asked.push(url);
      if (url.startsWith("/api/store-forecast")) return store;
      return { status: url.includes("open-meteo") ? 429 : 404, json: { reason: "Daily API request limit exceeded." } };
    });
    const got = load(lat, lon, "auto", "").then((f) => f, (err: Error) => err);
    await vi.advanceTimersByTimeAsync(20_000);
    return { got: await got, asked: asked.filter((u) => u.startsWith("/api/store-forecast")) };
  };
  it("stands in when Open-Meteo refuses and nobody else has the place, and says so", async () => {
    const { got, asked } = await asks(true, delhi);
    expect(got).toMatchObject({ source: "store", us: false, notice: "Open-Meteo's service isn't answering right now, so this is its forecast from its public store." });
    expect(asked).toEqual(["/api/store-forecast?lat=28.57&lon=77.12"]);
  });
  it("says from when an older one is", async () => {
    const { got } = await asks(true, delhi, { json: { at: Date.now() - 3 * 3_600_000, forecast: body(true) } });
    expect((got as { notice: string }).notice).toContain("from its public store, read ");
  });
  it("isn't asked without the setting, nor for a place in the US", async () => {
    expect((await asks(false, delhi)).asked).toEqual([]);
    // The National Weather Service is down as well.
    const us = await asks(true, [35.2, -97.4]);
    expect(us.asked).toEqual([]);
    expect((us.got as Error).message).toContain("limit exceeded");
  });
  it("leaves Open-Meteo's own reason when it has nothing either", async () => {
    const { got } = await asks(true, delhi, { status: 503, json: {} });
    expect((got as Error).message).toContain("limit exceeded");
  });
});

describe("the National Blend beside the best match", () => {
  const isBlend = (url: string) => url.includes("models=ncep_nbm_conus");
  /** Two days of hours with all the mix needs, `temp` °C throughout. */
  function full(temp: number) {
    const b = body(true);
    const all = (v: number) => b.hourly.time.map(() => v);
    return { ...b, hourly: { time: b.hourly.time, temperature_2m: all(temp), wind_speed_10m: all(3), wind_gusts_10m: all(5), precipitation_probability: all(0), weather_code: all(1) } };
  }
  /** `blend` answers the Blend's requests in turn; undefined hangs. */
  function serve(blend: (object | undefined | number)[]) {
    let n = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes("/valleys/")) return Promise.resolve(new Response("{", { status: 404 }));
        const a = isBlend(url) ? blend[Math.min(n++, blend.length - 1)] : full(20);
        if (a === undefined) return new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError"))));
        return Promise.resolve(typeof a === "number" ? new Response("{}", { status: a }) : new Response(JSON.stringify(a)));
      }),
    );
  }

  it("finds out how deep the place lies, and does without when the file doesn't come", async () => {
    const heights = readFileSync("public/valleys/44_-112.txt", "utf8");
    // Bozeman's airport, 1,364 m.
    const at = (m: number) => ({ ...full(5), elevation: m });
    const asked: string[] = [];
    let file: () => Promise<Response> = async () => new Response("", { status: 503 });
    vi.stubGlobal("fetch", vi.fn((url: string) => (asked.push(url), url.includes("/valleys/") ? file() : Promise.resolve(new Response(JSON.stringify(at(1364)))))));
    expect((await loadForecast(45.78, -111.15, "auto", "")).deep).toBe(0);
    file = async () => new Response(heights);
    expect((await loadForecast(45.78, -111.15, "auto", "")).deep).toBeGreaterThan(0.33);
    expect((await loadForecast(45.7, -111.1, "auto", "")).deep).toBeGreaterThan(0.33);
    expect(asked.filter((u) => u.includes("/valleys/"))).toHaveLength(2);
    expect(asked.some((u) => isBlend(u) && u.includes("elevation=nan"))).toBe(true);
  });

  it("takes a square on land, as Open-Meteo moves it, where the nearest one is the sea", async () => {
    const heights = readFileSync("public/valleys/44_-112.txt", "utf8");
    const asked: string[] = [];
    // The sea is warmer, and its square another one.
    let land: object = { ...full(10), elevation: 1364, latitude: 45.8 };
    const sea = { ...full(18), elevation: 0, latitude: 45.79 };
    vi.stubGlobal("fetch", vi.fn((url: string) => (asked.push(url), url.includes("/valleys/") ? Promise.resolve(new Response(heights)) : Promise.resolve(new Response(JSON.stringify(!isBlend(url) ? { ...full(10), elevation: 1364 } : url.includes("elevation=nan") ? sea : land))))));
    const f = await loadForecast(45.79, -111.13, "auto", "");
    expect(f.deep).toBe(0);
    // Not the sea's 18°: the land's 10, which a day's low and high move by a degree or two.
    expect(Math.max(...f.hourly.temp.slice(4, 40).map((v) => v!))).toBeLessThan(13);
    expect(asked.filter(isBlend).map((u) => u.includes("elevation=nan"))).toEqual([true, false]);
    // The same square both times: land at sea level, with its own temperatures.
    land = { ...sea, elevation: 1364 };
    vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(new Response(url.includes("/valleys/") ? heights : JSON.stringify(!isBlend(url) ? { ...full(10), elevation: 1364 } : url.includes("elevation=nan") ? sea : land)))));
    expect((await loadForecast(45.81, -111.13, "auto", "")).deep).toBeGreaterThan(0.33);
  });

  it("takes the weather of a square as high as the place, not of the nearest when that's far above: Lookout Point Dam, Oregon", async () => {
    // On December 31, 2026 the nearest square, on the slope above, made snow of six hours of drizzle.
    const weather = (temp: number, code: number, o: object) => {
      const f = full(temp);
      return { ...f, ...o, hourly: { ...f.hourly, weather_code: f.hourly.time.map(() => code), precipitation_probability: f.hourly.time.map(() => 90), snowfall: f.hourly.time.map(() => (code === 73 ? 0.5 : 0)), precipitation: f.hourly.time.map(() => 0.5) } };
    };
    const answers = (slope: number) => (url: string) =>
      Promise.resolve(new Response(url.includes("/valleys/") ? "" : JSON.stringify(!isBlend(url) ? { ...full(3), elevation: 210 } : url.includes("elevation=nan") ? weather(0, 73, { elevation: slope, latitude: 43.92 }) : weather(3, 53, { elevation: 210, latitude: 43.9 }))));
    const asked = () => vi.mocked(fetch).mock.calls.map(([u]) => String(u)).filter(isBlend).map((u) => u.includes("elevation=nan"));
    vi.stubGlobal("fetch", vi.fn(answers(434)));
    const f = await loadForecast(43.914, -122.753, "auto", "");
    expect(new Set(f.hourly.code.slice(2, 40))).toEqual(new Set([53]));
    expect(Math.max(...f.hourly.snowfall.slice(2, 40).map((v) => v!))).toBe(0);
    expect(f.deep).toBe(0);
    expect(asked()).toEqual([true, false]);
    // One that's about as high as the place needs no second question.
    vi.stubGlobal("fetch", vi.fn(answers(300)));
    expect(new Set((await loadForecast(43.95, -122.753, "auto", "")).hourly.code.slice(2, 40))).toEqual(new Set([73]));
    expect(asked()).toEqual([true]);
  });

  it("is mixed in when it's there, in the 48 states only", async () => {
    serve([full(10)]);
    const f = await loadForecast(35.5, -97.5, "auto", "");
    expect(f.mixed).toBe(true);
    expect(f.current.temp).toBeCloseTo(15, 0);
    serve([full(10)]);
    expect((await loadForecast(61.2, -149.9, "auto", "")).mixed).toBeUndefined();
    expect(vi.mocked(fetch).mock.calls.some(([u]) => isBlend(String(u)))).toBe(false);
    serve([full(10)]);
    expect((await loadForecast(35.5, -97.5, "gfs", "")).mixed).toBeUndefined();
  });

  it("a slow best match is no reason to ask for the Blend twice", async () => {
    for (const [k, slow] of [1500, 2400].entries()) {
      const after = (ms: number, o: object) => new Promise<Response>((r) => setTimeout(() => r(new Response(JSON.stringify(o))), ms));
      const fetched = vi.fn((url: string) => (url.includes("/valleys/") ? after(10, {}) : isBlend(url) ? after(100, full(10)) : after(slow, full(20))));
      vi.stubGlobal("fetch", fetched);
      const f = loadForecast(37.5 + k, -98.5, "auto", "");
      await vi.advanceTimersByTimeAsync(slow + 3000);
      expect((await f).mixed).toBe(true);
      expect(fetched.mock.calls.filter(([u]) => isBlend(u)), `best match after ${slow} ms`).toHaveLength(1);
    }
  });

  it("asks again when the first request hangs", async () => {
    serve([undefined, full(10)]);
    const f = loadForecast(36.5, -98.5, "auto", "");
    await vi.advanceTimersByTimeAsync(BLEND_WAIT_MS);
    expect((await f).mixed).toBe(true);
  });

  it("late or refused, today's forecast is shown as it is, after a moment", async () => {
    serve([undefined]);
    let got: unknown;
    void loadForecast(37.5, -99.5, "auto", "").then((f) => (got = f));
    await vi.advanceTimersByTimeAsync(BLEND_WAIT_MS + 20);
    expect(got).toMatchObject({ current: { temp: 20 } });
    expect(got).not.toHaveProperty("mixed");
    serve([500]);
    expect((await loadForecast(37.5, -99.5, "auto", "")).mixed).toBeUndefined();
  });

  it("one that fails for once doesn't change the forecast: the last one still counts", async () => {
    serve([full(10)]);
    const first = await loadForecast(38.5, -100.5, "auto", "");
    serve([500]);
    const next = await loadForecast(38.5, -100.5, "auto", "");
    expect(next.mixed).toBe(true);
    expect(next.current.temp).toBeCloseTo(first.current.temp!, 1);
  });

  // Last: how old the run is stays known for half an hour.
  it("a Blend from a run half a day old isn't used, and a new one is", async () => {
    vi.useFakeTimers({ now: Date.now() + 3_600_000 });
    const load = async (hoursAgo: number, lon: number) => {
      vi.setSystemTime(Date.now() + 3_600_000);
      serve([full(10)]);
      const plain = vi.mocked(fetch).getMockImplementation()!;
      const note = JSON.stringify({ last_run_initialisation_time: Date.now() / 1000 - hoursAgo * 3600 });
      vi.mocked(fetch).mockImplementation((u, i) => (String(u).includes("meta.json") ? Promise.resolve(new Response(note)) : plain(u, i)));
      const f = loadForecast(39.5, lon, "auto", "");
      await vi.advanceTimersByTimeAsync(3000);
      return (await f).mixed;
    };
    expect(await load(14, -101.5)).toBeUndefined();
    expect(await load(2, -102.5)).toBe(true);
  });

  it("on a device whose clock is wrong, the right time counts", async () => {
    vi.useFakeTimers({ now: Date.now() + 9 * 3_600_000 });
    const FAST = 14 * 3_600_000;
    const right = Date.now() - FAST;
    // Four days, from the right time's hour on.
    const long = (temp: number) => {
      const b = full(temp);
      const time = Array.from({ length: 96 }, (_, i) => Math.floor(right / 3_600_000) * 3600 + i * 3600);
      return { ...b, current: { ...b.current, time: time[0] }, hourly: Object.fromEntries(Object.entries(b.hourly).map(([k, v]) => [k, k === "time" ? time : time.map(() => v[0])])), daily: { time: [time[0]], temperature_2m_max: [25] } };
    };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(JSON.stringify(u.includes("meta.json") ? { last_run_initialisation_time: right / 1000 - 7200 } : long(isBlend(u) ? 10 : 20)))));
    setClock(-FAST, true);
    try {
      const f = loadForecast(40.5, -103.5, "auto", "");
      await vi.advanceTimersByTimeAsync(3000);
      expect((await f).mixed).toBe(true);
    } finally {
      setClock(0, false);
    }
  });
});

describe("a request that hangs", () => {
  const hang = (s: AbortSignal) => new Promise<string>((_, no) => s.addEventListener("abort", () => no(s.reason)));

  it("is asked again after two seconds, not before, and then the second answer counts", async () => {
    const again = vi.fn(async () => "second");
    const got = firstAnswer([{ after: 0, run: hang }, { after: AGAIN_MS, run: again, onlyIfSlow: true }]);
    await vi.advanceTimersByTimeAsync(AGAIN_MS - 10);
    expect(again).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(await got).toBe("second");
  });

  it("a quick answer asks once", async () => {
    const again = vi.fn(async () => "second");
    expect(await firstAnswer([{ after: 0, run: async () => "first" }, { after: AGAIN_MS, run: again }])).toBe("first");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(again).not.toHaveBeenCalled();
  });

  it("after a refusal the same service isn't asked again, but the next one at once", async () => {
    const again = vi.fn(async () => "same");
    const no = async () => Promise.reject(new Error("used up"));
    expect(await firstAnswer([{ after: 0, run: no }, { after: AGAIN_MS, run: again, onlyIfSlow: true }, { after: OTHER_MS, run: async () => "other" }])).toBe("other");
    expect(again).not.toHaveBeenCalled();
    await expect(firstAnswer([{ after: 0, run: no }, { after: AGAIN_MS, run: again, onlyIfSlow: true }])).rejects.toThrow("used up");
  });

  it("the slow ones are cancelled once one has answered", async () => {
    let first: AbortSignal | undefined;
    const got = firstAnswer([{ after: 0, run: (s) => ((first = s), hang(s)) }, { after: AGAIN_MS, run: async () => "second" }]);
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    await got;
    expect(first?.aborted).toBe(true);
  });
});

describe("loadForecast", () => {
  it("asks Open-Meteo for the chosen model", async () => {
    const urls: string[] = [];
    mockFetch((url) => (urls.push(url), { json: body(true) }));
    const f = await loadForecast(35.2, -97.4, "ecmwf", "", undefined);
    expect(urls[0]).toContain("models=ecmwf_ifs025");
    expect(f.source).toBe("ecmwf");
    expect(f.notice).toBeUndefined();
  });

  it("falls back to the best match, with a notice, when a model has nothing here", async () => {
    mockFetch((url) => ({ json: body(!url.includes("models=")) }));
    const f = await loadForecast(35.2, -97.4, "nbm", "", undefined);
    expect(f.source).toBeUndefined();
    expect(f.notice).toMatch(/NWS National Blend has no forecast for this location/);
  });

  it("says the same when the service refuses the place outright, as it does for the US blend abroad", async () => {
    mockFetch((url) => (url.includes("models=") ? { status: 400, json: { error: true, reason: "No data is available for this location" } } : { json: body(true) }));
    const f = await loadForecast(48.86, 2.35, "nbm", "", undefined);
    expect(f.notice).toBe("NWS National Blend has no forecast for this location, so this is Open-Meteo's best match.");
  });

  it("a model that's down is said to be down", async () => {
    mockFetch((url) => (url.includes("models=") ? { status: 500, json: {} } : { json: body(true) }));
    expect((await loadForecast(35.2, -97.4, "nbm", "", undefined)).notice).toMatch(/Couldn't load NWS National Blend right now/);
  });

  it("quotes Google where it says something of its own", async () => {
    mockFetch((url) => (url.includes("googleapis") ? { status: 403, json: { error: { message: "Try again next week." } } } : { json: body(true) }));
    expect((await loadForecast(35.2, -97.4, "google", "key", undefined)).notice).toBe("Google: Try again next week.");
  });

  it("asks for a key before using Google, and reports a rejected key", async () => {
    mockFetch((url) => (url.includes("googleapis") ? { status: 400, json: { error: { message: "API key not valid. Please pass a valid API key." } } } : { json: body(true) }));
    expect((await loadForecast(35.2, -97.4, "google", "", undefined)).notice).toMatch(/Add your Google Weather API key/);
    const f = await loadForecast(35.2, -97.4, "google", "bad-key", undefined);
    expect(f.notice).toBe("Google says this API key isn't valid.");
    expect(f.current.temp).toBe(20);
  });

  it("tags keys without exposing them", () => {
    expect(keyTag("")).toBe("none");
    expect(keyTag("AIzaSecret")).not.toContain("Secret");
    expect(keyTag("a")).not.toBe(keyTag("b"));
  });
});
