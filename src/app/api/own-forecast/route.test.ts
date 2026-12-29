import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const ask = (q: string) => GET(new Request(`https://app.example/api/own-forecast${q}`));

describe("/api/own-forecast", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("is off without its setting, and asks nobody", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    expect((await ask("?lat=40&lon=-90")).status).toBe(404);
    expect(fetched).not.toHaveBeenCalled();
  });
  it("hands on the answer of the server beside it, and says when there is none", async () => {
    vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", "stand-in");
    const asked: string[] = [];
    const f = { source: "own", run: Date.now() - 3_600_000, lat: 40.123, lon: -90, hourly: { time: Array.from({ length: 48 }, (_, i) => i), temp: Array.from({ length: 48 }, (_, i) => i / 4) }, daily: { time: [0] } };
    vi.stubGlobal("fetch", (url: string) => (asked.push(url), Promise.resolve(Response.json(f))));
    const res = await ask("?lat=40.12345&lon=-90&x=1");
    expect(await res.json()).toEqual(f);
    expect(asked).toEqual(["http://127.0.0.1:8090/forecast?lat=40.123&lon=-90.000"]);
    expect((await ask("?lat=north&lon=-90")).status).toBe(400);
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ error: "No recent run" }, { status: 503 })));
    expect((await ask("?lat=40&lon=-90")).status).toBe(503);
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("refused")));
    const none = await ask("?lat=40&lon=-90");
    expect([none.status, none.headers.get("cache-control")]).toEqual([503, "no-store"]);
  });
});
