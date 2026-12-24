import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DAY = 86_400_000;
const server = vi.hoisted(() => ({ saved: false, asking: false, fail: false, keepMs: 30 * 86_400_000, asked: 0 }));
vi.mock("@/lib/server/flood-zones", () => {
  const zones = () => ({ body: Uint8Array.of(1, 2, 3), keepMs: server.keepMs });
  return {
    savedFloodZones: () => (server.saved ? zones() : null),
    askingForFloodZones: () => server.asking,
    floodZones: async () => {
      server.asked++;
      if (server.fail) throw new Error("FEMA answered 503");
      return zones();
    },
  };
});
const { GET } = await import("./route");

const get = (z: string, x: string, y: string, ip = "192.0.2.1") => GET(new Request(`https://storm.test/api/flood-zones/${z}/${x}/${y}`, { headers: { "x-forwarded-for": ip } }), { params: Promise.resolve({ z, x, y }) });

let clock = Date.UTC(2026, 0, 1);
beforeEach(() => {
  Object.assign(server, { saved: false, asking: false, fail: false, keepMs: 30 * DAY, asked: 0 });
  vi.useFakeTimers({ toFake: ["Date"], now: (clock += 10 * 60_000) });
});
afterEach(() => void vi.useRealTimers());

describe("/api/flood-zones/[z]/[x]/[y]", () => {
  it("lets Cloudflare and browsers keep a square as long as it's good", async () => {
    const res = await get("13", "2046", "3381");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=2592000, s-maxage=2592000");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3));
    server.keepMs = 600_000;
    expect((await get("13", "2046", "3381")).headers.get("cache-control")).toBe("public, max-age=600, s-maxage=600");
  });

  it("only has squares of one zoom, where FEMA maps", async () => {
    for (const [z, x, y] of [["12", "1023", "1690"], ["13", "4096", "2700"], ["13", "-1", "3381"], ["13", "2046.5", "3381"], ["13", "2046", "3381.png"], ["13", "", "0x1"], ["13", "9999999", "1"]] as const) expect((await get(z, x, y)).status, `${z}/${x}/${y}`).toBe(400);
    expect(server.asked).toBe(0);
  });

  it("never lets a failure be kept", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    server.fail = true;
    const res = await get("13", "2046", "3381");
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("is rate-limited per IP", async () => {
    server.saved = true;
    for (let i = 0; i < 120; i++) expect((await get("13", "2046", "3381")).status).toBe(200);
    expect((await get("13", "2046", "3381")).status).toBe(429);
    expect((await get("13", "2046", "3381", "192.0.2.2")).status).toBe(200);
  });

  it("has a cap on what FEMA is asked for in all, which saved squares and ones under way don't use up", async () => {
    const from = (i: number) => get("13", "2046", "3381", `203.0.113.${i % 250}`);
    let ok = 0;
    for (let i = 0; i < 300; i++) ok += +((await from(i)).status === 200);
    expect(ok).toBe(240);
    server.asking = true;
    expect((await from(300)).status).toBe(200);
    Object.assign(server, { asking: false, saved: true });
    expect((await from(301)).status).toBe(200);
  });
});
