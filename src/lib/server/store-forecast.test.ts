import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/store-forecast/route";
import { A_MINUTE, forgetAll, KEPT_MS, storeForecast } from "./store-forecast";

const MIN = 60_000;
const answer = (temp: number | null = 20) => {
  const from = Math.floor(Date.now() / 3_600_000) * 3600 - 24 * 3600;
  const time = Array.from({ length: 240 }, (_, i) => from + i * 3600);
  return { latitude: 1, longitude: 2, hourly: { time, temperature_2m: time.map(() => temp) } };
};
const ok = () => Promise.resolve(Response.json(answer()));

describe("the forecast from the public store", () => {
  const fetched = vi.fn<(url: string) => Promise<Response>>(ok);
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 29, 2) });
    forgetAll();
    fetched.mockReset().mockImplementation(ok);
    vi.stubGlobal("fetch", fetched);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("asks the program beside the app what the page asks Open-Meteo, once for a place in half an hour", async () => {
    const [a, b] = await Promise.all([storeForecast(28.5701, 77.1199), storeForecast(28.5698, 77.12)]);
    expect(a).toEqual(b);
    expect(fetched).toHaveBeenCalledTimes(1);
    const url = new URL(fetched.mock.calls[0]![0]);
    expect([url.origin, url.pathname, url.searchParams.get("latitude"), url.searchParams.get("forecast_days")]).toEqual(["http://127.0.0.1:8095", "/v1/forecast", "28.5700", "10"]);
    vi.advanceTimersByTime(29 * MIN);
    await storeForecast(28.57, 77.12);
    expect(fetched).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2 * MIN);
    await storeForecast(28.57, 77.12);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("gives the last answer while the program is silent, and none once that is too old", async () => {
    const first = await storeForecast(28.57, 77.12);
    fetched.mockImplementation(() => Promise.reject(new TypeError("refused")));
    vi.advanceTimersByTime(60 * MIN);
    expect(await storeForecast(28.57, 77.12)).toEqual(first);
    vi.advanceTimersByTime(KEPT_MS);
    expect(await storeForecast(28.57, 77.12)).toBeNull();
  });

  it("leaves a silent program alone, longer each time", async () => {
    fetched.mockImplementation(() => Promise.resolve(new Response("busy", { status: 503 })));
    const asks = async () => {
      const before = fetched.mock.calls.length;
      await storeForecast(1, 2);
      return fetched.mock.calls.length > before;
    };
    expect(await asks()).toBe(true);
    for (const pause of [1, 2, 4, 8, 16, 30, 30]) {
      vi.advanceTimersByTime(pause * MIN - 1000);
      expect(await asks()).toBe(false);
      vi.advanceTimersByTime(2000);
      expect(await asks()).toBe(true);
    }
    fetched.mockImplementation(ok);
    vi.advanceTimersByTime(31 * MIN);
    expect(await storeForecast(1, 2)).not.toBeNull();
  });

  it("counts several failures at once as one", async () => {
    fetched.mockImplementation(() => Promise.reject(new TypeError("refused")));
    await Promise.all([1, 2, 3, 4, 5].map((n) => storeForecast(n, n)));
    vi.advanceTimersByTime(MIN + 1);
    fetched.mockImplementation(ok);
    expect(await storeForecast(9, 9)).not.toBeNull();
  });

  it("takes no forecast with gaps", async () => {
    fetched.mockImplementation(() => Promise.resolve(Response.json(answer(null))));
    expect(await storeForecast(1, 2)).toBeNull();
  });

  it("asks for no more places a minute than were measured", async () => {
    for (let i = 0; i < A_MINUTE + 5; i++) await storeForecast(i / 10, 5);
    expect(fetched).toHaveBeenCalledTimes(A_MINUTE);
    vi.advanceTimersByTime(MIN + 1);
    await storeForecast(50, 6);
    expect(fetched).toHaveBeenCalledTimes(A_MINUTE + 1);
  });

  it("is off without its setting, and says when it can't be had", async () => {
    const get = (q: string) => GET(new Request(`https://app.example/api/store-forecast${q}`));
    expect((await get("?lat=1&lon=2")).status).toBe(404);
    vi.stubEnv("NEXT_PUBLIC_STORE_FORECAST", "on");
    expect((await get("?lat=95&lon=2")).status).toBe(400);
    expect((await get("?lat=1")).status).toBe(400);
    const res = await get("?lat=1&lon=2");
    expect([res.status, ((await res.json()) as { at: number }).at]).toEqual([200, Date.now()]);
    fetched.mockImplementation(() => Promise.reject(new TypeError("refused")));
    const none = await get("?lat=3&lon=4");
    expect([none.status, none.headers.get("cache-control")]).toEqual([503, "no-store"]);
  });
});
