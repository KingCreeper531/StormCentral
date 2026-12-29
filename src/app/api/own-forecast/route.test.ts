import { afterEach, describe, expect, it, vi } from "vitest";
import { ownForecast } from "@/lib/server/__fixtures__/own-forecast";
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
    const f = { ...ownForecast(), lat: 40.123 };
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
  it("says when the run in use began, without a forecast", async () => {
    expect((await ask("?run")).status).toBe(404); // off
    vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", "stand-in");
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string) => (asked.push(url), Promise.resolve(Response.json({ ok: true, run: "2026-12-28T18:00:00.000Z", trouble: null }))));
    const res = await ask("?run");
    expect(await res.json()).toEqual({ run: "2026-12-28T18:00:00.000Z" });
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(asked).toEqual(["http://127.0.0.1:8090/status"]);
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ ok: false, run: null }, { status: 503 })));
    expect((await ask("?run")).status).toBe(503);
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("refused")));
    expect((await ask("?run")).status).toBe(503);
  });
});
