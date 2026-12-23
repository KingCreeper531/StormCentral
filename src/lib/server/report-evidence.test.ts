import { deflateSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nearestEcho } from "../report-check";
import { echoField, live, mosaicUrl, parseSpot, parseStations, within } from "./report-evidence";

/** A PNG with an alpha channel, transparent except for these pixels. */
function png(size: number, spots: [x: number, y: number, r: number, g: number, b: number][]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]); // CRC isn't checked
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (const [x, y, r, g, b] of spots) raw.set([r, g, b, 255], y * (size * 4 + 1) + 1 + x * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

afterEach(() => vi.unstubAllGlobals());

describe("the radar mosaic around a place", () => {
  it("reads dBZ back from NOAA's colours", () => {
    // Pure red is 50 dBZ, dark green about 33, white-ish 65 on NOAA's scale; blue-black isn't on it.
    const f = echoField(png(20, [[10, 5, 0xfd, 0x01, 0x01], [3, 3, 0x0b, 0x88, 0x0f], [4, 4, 0, 0, 60]]), 0, 100);
    expect(f.dbz[5 * 20 + 10]).toBeGreaterThanOrEqual(48);
    expect(f.dbz[5 * 20 + 10]).toBeLessThanOrEqual(52);
    expect(f.dbz[3 * 20 + 3]).toBeGreaterThan(26);
    expect(f.dbz[3 * 20 + 3]).toBeLessThan(38);
    expect(f.dbz[4 * 20 + 4]).toBe(-99);
    expect(f.dbz[0]).toBe(-99);
    // 10 km a pixel: the red one is 4.5 rows up, half a column right.
    expect(nearestEcho(f, 45)).toMatchObject({ km: expect.closeTo(45.3, 0), deg: expect.closeTo(6.3, 0) });
  });

  it("asks for one small square around the place, at one time", () => {
    const u = new URL(mosaicUrl({ lat: 35.22, lon: -97.44 }, "2026-12-23T07:20:00.000Z"));
    expect(u.host).toBe("opengeo.ncep.noaa.gov");
    expect(u.searchParams.get("layers")).toBe("conus_bref_qcd");
    expect(u.searchParams.get("width")).toBe("100");
    expect(u.searchParams.get("time")).toBe("2026-12-23T07:20:00.000Z");
    const [w, , e] = u.searchParams.get("bbox")!.split(",").map(Number);
    expect((e! - w!) / 1000).toBeCloseTo(220 / Math.cos((35.22 * Math.PI) / 180), 0);
  });

  it("asks nobody about places the mosaic doesn't cover", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    expect(await live.echo({ lat: 48.86, lon: 2.35 }, Date.now())).toBeNull();
    expect(await live.echo({ lat: 21.3, lon: -157.86 }, Date.now())).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("weather stations", () => {
  it("reads temperature, gusts and snow from airport reports", () => {
    const rows = [
      { icaoId: "KOUN", lat: 35.24, lon: -97.47, obsTime: 1681950900, elev: 357, temp: -1.1, wgst: 35, wxString: "-SN BR" },
      { icaoId: "KOKC", lat: "35.39", lon: "-97.6", obsTime: 1681950900, temp: null, wgst: null, wxString: null },
      { icaoId: "KBAD" },
      null,
    ];
    expect(parseStations(rows)).toEqual([
      { lat: 35.24, lon: -97.47, at: 1681950900000, elevM: 357, tempC: -1.1, gustMs: 18, wintry: true },
      { lat: 35.39, lon: -97.6, at: 1681950900000, elevM: null, tempC: null, gustMs: null, wintry: false },
    ]);
    expect(parseStations(null)).toEqual([]);
    expect(parseStations({ error: "x" })).toEqual([]);
  });
});

describe("the temperature at the place itself", () => {
  const at = Date.parse("2026-12-23T11:40:00Z");
  const hour = (h: number) => Date.UTC(2026, 11, 23, h) / 1000;

  it("is the hour nearest to the report, with the height of the ground", () => {
    expect(parseSpot({ elevation: 1650, hourly: { time: [hour(10), hour(11), hour(12), hour(13)], temperature_2m: [-6, -5, -4.5, -4] } }, at)).toEqual({ tempC: -4.5, elevM: 1650 });
    expect(parseSpot({ hourly: { time: [hour(11), hour(12)], temperature_2m: [-5, null] } }, at)).toEqual({ tempC: -5, elevM: null });
    expect(parseSpot({ elevation: 1650, hourly: { time: [hour(8)], temperature_2m: [-6] } }, at)).toBeNull();
    for (const nothing of [null, {}, { error: true, reason: "Daily API request limit exceeded." }, { hourly: { time: "x" } }]) expect(parseSpot(nothing, at)).toBeNull();
  });

  it("is asked for at the rounded position everybody sees", async () => {
    const fetched = vi.fn(async (..._: unknown[]) => Response.json({ elevation: 357, hourly: { time: [hour(12)], temperature_2m: [4] } }));
    vi.stubGlobal("fetch", fetched);
    expect(await live.spot({ lat: 35.2234, lon: -97.4412 }, at)).toEqual({ tempC: 4, elevM: 357 });
    const url = new URL(String(fetched.mock.calls[0]![0]));
    expect(url.host).toBe("api.open-meteo.com");
    expect([url.searchParams.get("latitude"), url.searchParams.get("longitude")]).toEqual(["35.22", "-97.44"]);
  });
});

describe("a source that is down", () => {
  it("counts as missing after a while instead of holding anything up", async () => {
    expect(await within(() => Promise.reject(new Error("down")), null)).toBeNull();
    expect(await within(() => new Promise(() => {}), null, 10)).toBeNull();
    expect(await within(async () => 5, null, 1000)).toBe(5);
  });
});
