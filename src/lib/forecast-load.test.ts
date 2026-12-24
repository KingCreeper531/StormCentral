import { afterEach, describe, expect, it, vi } from "vitest";
import { AGAIN_MS, firstAnswer, keyTag, loadForecast, OTHER_MS } from "./forecast-load";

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

afterEach(() => vi.unstubAllGlobals());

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
    vi.useFakeTimers();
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
    vi.useRealTimers();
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

describe("a request that hangs", () => {
  const hang = (s: AbortSignal) => new Promise<string>((_, no) => s.addEventListener("abort", () => no(s.reason)));

  it("is asked again after two seconds, not before, and then the second answer counts", async () => {
    vi.useFakeTimers();
    const again = vi.fn(async () => "second");
    const got = firstAnswer([{ after: 0, run: hang }, { after: AGAIN_MS, run: again, onlyIfSlow: true }]);
    await vi.advanceTimersByTimeAsync(AGAIN_MS - 10);
    expect(again).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect(await got).toBe("second");
    vi.useRealTimers();
  });

  it("a quick answer asks once", async () => {
    vi.useFakeTimers();
    const again = vi.fn(async () => "second");
    expect(await firstAnswer([{ after: 0, run: async () => "first" }, { after: AGAIN_MS, run: again }])).toBe("first");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(again).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("after a refusal the same service isn't asked again, but the next one at once", async () => {
    const again = vi.fn(async () => "same");
    const no = async () => Promise.reject(new Error("used up"));
    expect(await firstAnswer([{ after: 0, run: no }, { after: AGAIN_MS, run: again, onlyIfSlow: true }, { after: OTHER_MS, run: async () => "other" }])).toBe("other");
    expect(again).not.toHaveBeenCalled();
    await expect(firstAnswer([{ after: 0, run: no }, { after: AGAIN_MS, run: again, onlyIfSlow: true }])).rejects.toThrow("used up");
  });

  it("the slow ones are cancelled once one has answered", async () => {
    vi.useFakeTimers();
    let first: AbortSignal | undefined;
    const got = firstAnswer([{ after: 0, run: (s) => ((first = s), hang(s)) }, { after: AGAIN_MS, run: async () => "second" }]);
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    await got;
    expect(first?.aborted).toBe(true);
    vi.useRealTimers();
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
