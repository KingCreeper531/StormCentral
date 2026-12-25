import { describe, expect, it } from "vitest";
import { writeTile } from "../../src/lib/own-map/mvt";
import { sunCrossings } from "../../src/lib/astro/sun";
import { allowed, PICTURES, tooSlow, type Device } from "./allowed";
import { prisms, rings } from "./prisms";
import { fallingAt, fallingFrom, kindOf, NO_RADAR, OLDEST_MS, RAIN, sayFalling, shareOf, SNOW, type RadarCut, UNSURE } from "./radar-cut";
import { sunlight } from "./sunlight";

const light = (at: string, lat: number, lon: number, dark = false, clouds = 0) => sunlight(new Date(at), lat, lon, { dark, clouds });
const CHICAGO = [41.8827, -87.6278] as const;

describe("the sun", () => {
  // The height at noon is 90° less the latitude plus how far north the sun stands: 23.44° at the solstices, 0 at the equinoxes.
  it.each([
    ["Chicago, winter", 41.8827, -87.6278, "2026-12-21", 24.68],
    ["Chicago, summer", 41.8827, -87.6278, "2026-06-21", 71.56],
    ["Norman, spring", 35.2205, -97.4425, "2026-03-20", 54.78],
    ["Miami, summer", 25.7735, -80.1905, "2026-06-21", 87.67],
  ])("is as high at noon as it has to be: %s", (_, lat, lon, day, height) => {
    let most = -90;
    for (let m = 0; m < 1440; m++) most = Math.max(most, light(new Date(Date.parse(`${day}T06:00Z`) + m * 60_000).toISOString(), lat, lon).altitude);
    expect(Math.abs(most - height)).toBeLessThan(0.2);
  });

  it("rises and sets in Chicago on December 21, 2026 when timeanddate.com says so (7:14 to 7:16, 16:22 to 16:24)", () => {
    const [up, down] = sunCrossings(new Date("2026-12-21T08:00Z"), 20, ...CHICAGO, -0.833).map((c) => c.time.getTime());
    expect(Math.abs(up! - Date.parse("2026-12-21T13:15Z"))).toBeLessThan(2 * 60_000);
    expect(Math.abs(down! - Date.parse("2026-12-21T22:23Z"))).toBeLessThan(2 * 60_000);
  });

  it("throws shadows away from itself, as long as its height says", () => {
    const noon = light("2026-12-21T17:49Z", ...CHICAGO);
    expect(Math.abs(noon.shadow![0])).toBeLessThan(0.05); // neither east nor west
    expect(noon.shadow![1]).toBeCloseTo(-1 / Math.tan((24.68 * Math.PI) / 180), 1); // north
    expect(light("2026-06-21T13:00Z", ...CHICAGO).shadow![0]).toBeLessThan(0); // morning: to the west
    expect(light("2026-06-21T23:00Z", ...CHICAGO).shadow![0]).toBeGreaterThan(0);
  });

  it("throws none at night or under closed clouds, and lights windows only once it's dark", () => {
    expect(light("2026-12-22T03:00Z", ...CHICAGO)).toMatchObject({ shadow: null, night: 1 });
    expect(light("2026-12-21T17:49Z", ...CHICAGO, false, 1).shadow).toBeNull();
    expect(light("2026-12-21T17:49Z", ...CHICAGO).night).toBe(0);
  });

  it("leaves the ground as it is while a warning is on the map, at every hour", () => {
    for (const dark of [true, false])
      for (let h = 0; h < 24; h++) {
        const s = sunlight(new Date(Date.parse("2026-12-21T00:00Z") + h * 3_600_000), ...CHICAGO, { dark, warning: true });
        expect([s.lit[3], s.shade[3], s.shadow, s.windows]).toEqual([0, 0, null, false]);
      }
  });

  it("never jumps: a minute later the light is nearly the same", () => {
    for (const dark of [true, false]) {
      let before = light("2026-12-21T06:00Z", ...CHICAGO, dark);
      for (let m = 1; m <= 1440; m++) {
        const next = light(new Date(Date.parse("2026-12-21T06:00Z") + m * 60_000).toISOString(), ...CHICAGO, dark);
        for (const k of ["lit", "shade"] as const) expect(Math.abs(next[k][3] - before[k][3])).toBeLessThan(0.02);
        expect(Math.abs(next.light.intensity - before.light.intensity)).toBeLessThan(0.02);
        before = next;
      }
    }
  });
});

describe("the radar's square", () => {
  const cut: RadarCut = { time: 1_000_000_000, west: -88, north: 42, cell: 0.01, size: 2, rate: [30, 0, NO_RADAR, 1], kind: [SNOW, SNOW, RAIN, RAIN] };
  const at = (lat: number, lon: number, later = 0) => fallingAt(cut, lat, lon, cut.time + later);
  it("lets something fall only where the radar has it", () => {
    expect(at(41.995, -87.995)?.kind).toBe(SNOW);
    expect(at(41.995, -87.985)).toBeNull(); // nothing there
    expect(at(41.985, -87.995)).toBeNull(); // no radar
    expect(at(41.985, -87.985)).toBeNull(); // too little
    expect(at(41.97, -87.995)).toBeNull(); // outside
    expect(at(41.995, -88.001)).toBeNull();
  });
  it("lets nothing fall once it's old, or without any", () => {
    expect(at(41.995, -87.995, OLDEST_MS)).not.toBeNull();
    expect(at(41.995, -87.995, OLDEST_MS + 1)).toBeNull();
    expect(fallingAt(null, 41.995, -87.995, 0)).toBeNull();
  });
  it("says what it knows, and no more", () => {
    const say = (lat: number, lon: number, later = 0) => sayFalling(cut, lat, lon, cut.time + later);
    expect(say(41.995, -87.995, 180_000)).toBe("Snow · NOAA radar, 3 min ago");
    expect(say(41.995, -87.985)).toBe("No rain or snow on radar here · NOAA radar, just now");
    expect(say(41.985, -87.995)).toBe("No radar looks here");
    expect(say(41.995, -87.995, 28 * 60_000)).toBe("NOAA radar is 28 min old, too old to show rain or snow");
  });
  it("draws more for more", () => {
    expect(shareOf(5, RAIN)).toBeLessThan(shareOf(50, RAIN));
    expect(shareOf(20, SNOW)).toBeGreaterThan(shareOf(20, RAIN));
    expect(shareOf(NO_RADAR, RAIN)).toBe(0);
  });
  it("knows NOAA's numbers", () => expect([-3, 0, 1, 3, 7, 10, 91].map(kindOf)).toEqual([0, 0, 1, 2, 3, UNSURE, 1]));
  it("tells from the radar picture and the temperature alone", () => {
    expect([fallingFrom(8, -3), fallingFrom(8, 6), fallingFrom(25, 6), fallingFrom(25, 1.5), fallingFrom(25, null), fallingFrom(NaN, -3)].map((f) => f?.kind)).toEqual([SNOW, undefined, RAIN, UNSURE, UNSURE, undefined]);
    expect(fallingFrom(50, 6)!.share).toBe(1);
    expect(fallingFrom(20, 6)!.share).toBeCloseTo(0.2);
  });
  it("asks the thermometer where NOAA can't tell rain from snow", () => {
    const with_ = (celsius?: number) => fallingAt({ ...cut, kind: cut.kind.map(() => UNSURE), celsius }, 41.995, -87.995, cut.time)?.kind;
    expect([with_(), with_(0), with_(1.5), with_(4)]).toEqual([UNSURE, SNOW, UNSURE, RAIN]);
  });
});

describe("the buildings' shapes", () => {
  const zig = (n: number) => (n << 1) ^ (n >> 31);
  const bytes = (v: number[]) => Uint8Array.from(v.flatMap((n) => { const o = []; for (; n > 127; n >>>= 7) o.push((n & 127) | 128); return [...o, n]; }));
  const square = (x: number, y: number, s: number, back = false) => bytes([9, zig(x), zig(y), 26, ...(back ? [0, s, s, 0, 0, -s] : [s, 0, 0, s, -s, 0]).map(zig), 15]);
  const tile = (props: Record<string, number>, back = false) => writeTile([{ name: "buildings", extent: 4096, features: [{ type: 3, props, shape: square(100, 200, 50, back) }] }]).slice().buffer;
  it("reads a square", () => expect(rings(square(100, 200, 50))).toEqual([[100, 200, 150, 200, 150, 250, 100, 250]]));
  it("makes four walls and a roof of two triangles, with heights in decimeters", () => {
    const p = prisms(tile({ h: 30, m: 5 }), 0.5);
    expect([p.buildings, p.nWalls, p.corners.length]).toEqual([1, 4, 6]);
    const w = new Uint16Array(p.walls);
    expect([w[4], w[5], w[7]]).toEqual([50, 300, 250]);
    expect(new Uint16Array(prisms(tile({}), 0.5).walls)[5]).toBe(40); // height not known
  });
  it("runs all walls the same way, whichever way the ring does", () => {
    const first = (back: boolean) => { const w = new Uint16Array(prisms(tile({ h: 9 }, back), 1).walls); let sum = 0; for (let i = 0; i < 32; i += 8) sum += w[i]! * w[i + 3]! - w[i + 2]! * w[i + 1]!; return Math.sign(sum); };
    expect(first(true)).toBe(first(false));
  });
  it("leaves out a building whose parts are there instead", () => expect(prisms(tile({ h: 30, p: 1 }), 0.5).nWalls).toBe(0));
  it("takes an empty tile", () => expect(prisms(new ArrayBuffer(0), 1).nWalls).toBe(0));
});

describe("what a device gets", () => {
  const good: Device = { lessMotion: false, saveData: false, battery: 0.8, charging: false, memory: 8, cores: 8 };
  it("turns off by itself", () => {
    expect(allowed(good)).toBe(true);
    for (const bad of [{ lessMotion: true }, { saveData: true }, { battery: 0.15 }, { memory: 2 }, { cores: 2 }]) expect(allowed({ ...good, ...bad })).toBe(false);
    expect(allowed({ ...good, battery: 0.15, charging: true })).toBe(true);
    expect(allowed({ ...good, battery: null, memory: null, cores: null })).toBe(true);
  });
  it("counts as slow only after enough pictures", () => {
    const gaps = (ms: number, n = PICTURES) => Array<number>(n).fill(ms);
    expect([gaps(17), gaps(33), gaps(90, 10)].map(tooSlow)).toEqual([false, true, false]);
    expect(tooSlow([...gaps(17), 400, 400])).toBe(false); // a hiccup
  });
});
