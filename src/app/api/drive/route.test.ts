import { afterEach, describe, expect, it, vi } from "vitest";

const loadNws = vi.fn();
vi.mock("@/lib/server/nws-map", () => ({ nwsMap: () => loadNws() }));
vi.mock("@/lib/server/town-near", () => ({ townNear: () => Promise.resolve("Norman, OK") }));

const airportsNow = vi.fn(async () => null as unknown);
vi.mock("@/lib/feeds/aviation", () => ({ airportsNow }));

const ANSWER = { seconds: 600, km: 16, roads: [["I 35", 16]], off: [0, 0], around: [], line: [[35.2, -97.4, 0, 0], [35.3, -97.5, 600, 16]], places: [{ at: 0, zone: "America/Chicago" }, { at: 1, zone: "America/Chicago" }], weather: null };
async function ask(body: unknown, on = true) {
  vi.resetModules();
  if (on) {
    vi.stubEnv("NEXT_PUBLIC_DRIVES", "on");
    vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", "stand-in");
  }
  const { POST } = await import("./route");
  return POST(new Request("https://app.example/api/drive", { method: "POST", body: JSON.stringify(body) }));
}
const q = { from: { lat: 35.2, lon: -97.4 }, to: { lat: 35.3, lon: -97.5 }, leave: Date.now() + 3_600_000 };

describe("/api/drive", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("isn't there without its setting or without our own forecast, and asks nobody", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    expect((await ask(q, false)).status).toBe(404);
    vi.stubEnv("NEXT_PUBLIC_DRIVES", "on");
    expect((await ask(q, false)).status).toBe(404);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("tells nobody where somebody goes but the server beside it, and keeps it out of addresses and caches", async () => {
    loadNws.mockResolvedValue({ alerts: [], missing: [] });
    const fetched = vi.fn(async () => Response.json(ANSWER));
    vi.stubGlobal("fetch", fetched);
    const res = await ask(q);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ km: 16, incomplete: false, warnings: [], stretches: null });
    expect(fetched.mock.calls.map((c) => (c as unknown[])[0])).toEqual(["http://127.0.0.1:8091/drive"]);
    // Every airport's report, whoever asks: not those beside the way.
    expect(airportsNow.mock.calls).toEqual([[]]);
  });

  it("never lets missing or old warnings pass for none", async () => {
    vi.stubGlobal("fetch", async () => Response.json(ANSWER));
    for (const list of [{ alerts: [], missing: null }, { alerts: [], missing: ["x"] }, { alerts: [], missing: [], asOf: Date.now() - 6 * 60_000 }]) {
      loadNws.mockResolvedValue(list);
      expect(await (await ask(q)).json()).toMatchObject({ incomplete: true });
    }
  });

  it("answers without warnings when none could be had, and says that nothing was looked at", async () => {
    vi.stubGlobal("fetch", async () => Response.json(ANSWER));
    loadNws.mockRejectedValue(new Error("down"));
    expect(await (await ask(q)).json()).toMatchObject({ incomplete: true, checked: null });
    loadNws.mockResolvedValue({ alerts: [], missing: [] });
    expect((await (await ask(q)).json()).checked).toBeGreaterThan(0);
  });

  it("doesn't wait for airports that don't come", async () => {
    vi.stubGlobal("fetch", async () => Response.json(ANSWER));
    loadNws.mockResolvedValue({ alerts: [], missing: [] });
    airportsNow.mockReturnValueOnce(new Promise(() => {}));
    const began = Date.now();
    expect(await (await ask(q)).json()).toMatchObject({ reported: [], incomplete: false });
    expect(Date.now() - began).toBeLessThan(5_000);
    airportsNow.mockRejectedValueOnce(new Error("down"));
    expect((await ask(q)).status).toBe(200);
  });

  it("says what's wrong", async () => {
    loadNws.mockResolvedValue({ alerts: [], missing: [] });
    vi.stubGlobal("fetch", async () => Response.json({ error: "no way" }, { status: 404 }));
    const none = await ask(q);
    expect([none.status, await none.json()]).toEqual([404, { error: "no way" }]);
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("refused")));
    expect((await ask(q)).status).toBe(503);
    expect((await ask({ from: { lat: "x", lon: 1 }, to: q.to, leave: 1 })).status).toBe(400);
  });
});
