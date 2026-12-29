import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { slantRange } from "@/lib/pro/nexrad/sweep";
import { HIDDEN, levelDbz, NOTHING, OVERLAP_KM, readPiece, SEES_KM, writePiece, type Piece } from "@/lib/radar/joined";
import { SITES_WITH_HEIGHT } from "@/lib/radar/site-heights";
import { areaNumber, canMeet, DIRECTIONS, ownArea, type Site } from "./area";
import { CANT_TELL } from "./clean";
import { levelOf, product, SCAN, type Echo } from "./fixtures/level3";
import { sees, seesUntil, withoutSlits } from "./hidden";
import { agreed, motion } from "./motion";
import { cut, gatesWithin, pack } from "./pack";

const site = (id: string): Site => {
  const [, , , lat, lon, heightM] = SITES_WITH_HEIGHT.find((s) => s[0] === `K${id}`)!;
  return { id, lat, lon, heightM };
};
const mainland = SITES_WITH_HEIGHT.filter(([id]) => id.startsWith("K")).map(([id]) => site(id.slice(1)));

describe("a radar's own area", () => {
  /** Two radars at the same height, 200 km apart, east and west. */
  const west: Site = { id: "WWW", lat: 0, lon: 0, heightM: 100 };
  const east: Site = { id: "EEE", lat: 0, lon: (200 / 6371) * (180 / Math.PI), heightM: 100 };
  const EAST = DIRECTIONS / 4;
  const border = (area: Float32Array, d: number) => area[d]! - OVERLAP_KM;

  it("ends halfway to a neighbour, and where it stops seeing enough", () => {
    const area = ownArea(west, [west, east]);
    expect(border(area, EAST)).toBeGreaterThan(96);
    expect(border(area, EAST)).toBeLessThan(102);
    expect(border(area, 3 * EAST)).toBe(SEES_KM);
    // Its neighbour comes from the other side.
    expect(Math.abs(border(area, EAST) + border(ownArea(east, [west, east]), 3 * EAST) - 200)).toBeLessThan(5);
  });

  it("has a smooth border", () => {
    const area = ownArea(west, [west, east]);
    // Straight up between the two, so its distance goes with 1 / sin.
    for (let d = EAST - 60; d < EAST + 60; d++) {
      const az = ((d + 0.5) / DIRECTIONS) * 2 * Math.PI;
      expect(border(area, d) * Math.sin(az)).toBeGreaterThan(99.5);
      expect(border(area, d) * Math.sin(az)).toBeLessThan(100.5);
    }
  });

  it("goes further when the neighbour is off or stands higher", () => {
    expect(border(ownArea(west, [west]), EAST)).toBe(SEES_KM);
    expect(border(ownArea(west, [west, { ...east, heightM: 800 }]), EAST)).toBeGreaterThan(115);
    expect(border(ownArea(west, [west, { ...east, heightM: 1e5 }]), EAST)).toBe(SEES_KM);
  });

  it("only counts the radars it says it does", () => {
    const area = (id: string, off: string[]) => ownArea(site(id), mainland.filter((s) => !off.includes(s.id)));
    const far = mainland.filter((s) => s.id !== "JKL" && !canMeet(s, site("JKL"))).map((s) => s.id);
    expect(far.length).toBeGreaterThan(80);
    expect(area("JKL", far)).toEqual(area("JKL", []));
    expect(area("JKL", ["LVX"])).not.toEqual(area("JKL", []));
  });

  it("has a number that changes with it, and leaves room for the one with classes", () => {
    const a = ownArea(site("JKL"), mainland);
    const b = a.slice();
    b[7]! += 2;
    expect(areaNumber(a, null)).toBe(areaNumber(a.slice(), null));
    expect(areaNumber(b, null)).not.toBe(areaNumber(a, null));
    expect(areaNumber(a, sees("JKL"))).not.toBe(areaNumber(a, null));
    expect(areaNumber(a, null) % 2).toBe(0);
    expect(new Set(mainland.map((s) => areaNumber(ownArea(s, mainland), sees(s.id)))).size).toBe(mainland.length);
  });
});

describe("mountains", () => {
  const flat = (peaks: Record<number, number> = {}) => Array.from({ length: 201 }, (_, km) => peaks[km] ?? 300);
  it("hide what's behind them once they cover half of the beam", () => {
    // 50 km out the beam's middle is 0.59 km above the dish, and the beam 0.8 km across.
    expect(seesUntil(flat(), 1, 325)).toBe(Infinity);
    expect(seesUntil(flat({ 50: 800 }), 1, 325)).toBe(Infinity);
    expect(seesUntil(flat({ 50: 1000 }), 1, 325)).toBe(50);
    expect(seesUntil(flat({ 50: 1000 }), 1, 900)).toBe(Infinity);
  });
  it("have no slits between them, and stay as wide as they are", () => {
    const km = new Uint8Array(DIRECTIONS).fill(255);
    km.fill(60, 100, 140);
    km[120] = 255;
    km.fill(70, 143, 150);
    km[300] = 80;
    const out = withoutSlits(km);
    expect([...out.subarray(98, 152)]).toEqual([255, 255, ...Array(40).fill(60), ...Array(3).fill(70), ...Array(7).fill(70), 255, 255]);
    expect(out[300]).toBe(80);
    expect(out[301]).toBe(255);
    // Also where the circle closes.
    const north = new Uint8Array(DIRECTIONS).fill(50);
    north[0] = 255;
    expect(withoutSlits(north).every((v) => v === 50)).toBe(true);
  });

  it("are known for every radar of the map", () => {
    for (const { id } of mainland) expect(sees(id), id).toHaveLength(DIRECTIONS);
    expect(sees("XXX")).toBeNull();
    // Denver sees the plains to the east, and not over the Rockies.
    const den = sees("FTG")!;
    expect(den[DIRECTIONS / 4]).toBe(255);
    expect(den[(3 * DIRECTIONS) / 4]).toBeLessThan(120);
    expect(sees("JAX")!.every((km) => km === 255)).toBe(true);
  });
});

describe("a piece", () => {
  const at = { site: "JKL", time: 1_766_520_611_000, area: 4_000_000_001 };
  const area = new Float32Array(DIRECTIONS).fill(100 + OVERLAP_KM);
  const echo: Echo = (_, km) => (km < 60 ? levelOf(30) : km < 70 ? levelOf(3) : km < 80 ? levelOf(-1) : 0);
  const scan = product(SCAN, echo);
  const end = gatesWithin(scan, area);
  const all = new Uint8Array(scan.data.length).fill(1);
  const value = (p: Piece, r: number, km: number) => p.data[r * p.nGates + Math.floor(slantRange(km, p.elevation) / p.gateKm)];

  it("has the levels of the scan inside the area, and says where there's nothing", () => {
    const p = cut(at, scan, all, end, null, true);
    expect(p.nGates).toBe(Math.max(...p.ends));
    expect(p.nGates * p.gateKm).toBeGreaterThanOrEqual(115);
    expect(p.nGates * p.gateKm).toBeLessThan(115.6);
    expect(levelDbz(value(p, 10, 40)!)).toBe(30);
    // Light snow is there, what's weaker isn't, but the radar did look.
    expect(levelDbz(value(p, 10, 65)!)).toBe(3);
    expect(value(p, 10, 75)).toBe(NOTHING);
    expect(value(p, 10, 90)).toBe(NOTHING);
  });

  it("tells what it can't see from what isn't there", () => {
    const keep = all.map((_, i) => (i % scan.nGates < 200 ? 1 : 0));
    // With the radar's classes, clean() says itself where it can't tell. Without them all that goes may well be rain.
    expect(value(cut(at, scan, keep, end, null, true), 10, 55)).toBe(NOTHING);
    expect(value(cut(at, scan, keep, end, null, false), 10, 55)).toBe(HIDDEN);
    expect(value(cut(at, scan, keep, end, null, false), 10, 90)).toBe(NOTHING);
    // Behind a mountain, also where some echo comes through.
    const mountain = new Uint8Array(DIRECTIONS).fill(255);
    mountain[10] = 30;
    const p = cut(at, scan, all, end, mountain, true);
    expect(levelDbz(value(p, 10, 25)!)).toBe(30);
    expect(value(p, 10, 40)).toBe(HIDDEN);
    expect(value(p, 10, 110)).toBe(HIDDEN);
    expect(levelDbz(value(p, 11, 40)!)).toBe(30);
    // Echo from a pulse before.
    const folded = product(SCAN, (_, km) => (km < 20 ? 1 : 0));
    expect(value(cut(at, folded, all, end, null, true), 10, 10)).toBe(HIDDEN);
    // Rain that the radar's own filter took out.
    expect(value(cut(at, scan, all.map(() => CANT_TELL), end, null, true), 10, 40)).toBe(HIDDEN);
    // Over the antenna itself, where scans never have anything: or there'd be a hole in the map at every radar.
    const near = cut(at, product(SCAN, (_, km) => (km > 2 && km < 60 ? levelOf(30) : 0)), all, end, null, true);
    expect([...near.data.subarray(0, 9)]).toEqual([...Array(8).fill(HIDDEN), levelOf(30)]);
  });

  /** Compared as bytes: element by element a third of a million of them takes minutes. */
  const same = (a: Piece, b: Piece) => {
    const { data, ...rest } = a;
    const { data: other, ...others } = b;
    expect(rest).toEqual(others);
    expect(Buffer.compare(data, other)).toBe(0);
  };

  it("comes back as it was", () => {
    const p = { ...cut(at, scan, all, end, null, true), motion: { east: 12.5, north: -3 } };
    same(readPiece(gunzipSync(pack(p))), p);
    expect(readPiece(writePiece({ ...p, motion: null })).motion).toBeNull();
    expect(readPiece(writePiece({ ...p, site: "CASBV" })).site).toBe("CASBV");
  });

  it("can be read by today's app when a later version says more, and not when it isn't one", () => {
    const p = cut(at, scan, all, end, null, true);
    const bytes = writePiece(p);
    const longer = new Uint8Array(bytes.length + 16);
    longer.set(bytes.subarray(0, 64));
    longer.fill(7, 48, 80);
    longer.set(bytes.subarray(64), 80);
    longer[1] = 80;
    same(readPiece(longer), p);
    const other = bytes.slice();
    other[0] = 2;
    expect(() => readPiece(other)).toThrow("Not a piece");
    expect(() => readPiece(bytes.subarray(0, 40))).toThrow("Not a piece");
    expect(() => readPiece(bytes.subarray(0, bytes.length - 1))).toThrow("cut off");
  });
});

describe("how storms move", () => {
  const MIN = 60_000;
  /** Storms of 12 and 20 km, moved on from where they were at 0 minutes, 18 m/s to the east and 9 to the north. */
  const scanAt = (minutes: number, size = 1): Piece => {
    const go = (minutes * 60) / 1000;
    const storms = [
      { x: 40, y: 30, d: 20 * size },
      { x: -60, y: 50, d: 12 * size },
      { x: 10, y: -80, d: 16 * size },
    ];
    const scan = product(SCAN, (az, km) => {
      const x = km * Math.sin((az * Math.PI) / 180);
      const y = km * Math.cos((az * Math.PI) / 180);
      const far = Math.min(...storms.map((s) => Math.hypot(x - s.x - 18 * go, y - s.y - 9 * go) / (s.d / 2)));
      return far < 1 ? levelOf(25 + Math.round(30 * (1 - far))) : 0;
    });
    return cut({ site: "JKL", time: minutes * MIN, area: 2 }, scan, new Uint8Array(scan.data.length).fill(1), gatesWithin(scan, new Float32Array(DIRECTIONS).fill(215)), null, true);
  };

  it("shows between two scans", () => {
    const before = scanAt(0);
    for (const minutes of [4, 7, 12]) {
      const m = motion(before, scanAt(minutes))!;
      expect(Math.hypot(m.east - 18, m.north - 9), `${minutes} min: ${m.east}, ${m.north}`).toBeLessThan(2);
    }
  });

  it("isn't guessed from a few specks, another storm or the wrong order", () => {
    expect(motion(scanAt(0, 0.1), scanAt(5, 0.1))).toBeNull();
    expect(motion(scanAt(5), scanAt(0))).toBeNull();
    const elsewhere = scanAt(5);
    elsewhere.data.fill(0);
    elsewhere.data.fill(levelOf(40), 400 * elsewhere.nGates, 440 * elsewhere.nGates);
    expect(motion(scanAt(0), elsewhere)).toBeNull();
  });

  it("is checked against the neighbours", () => {
    const near = [{ east: 20, north: 5 }, { east: 22, north: 6 }, { east: 21, north: 4 }, { east: 19, north: 5 }];
    expect(agreed({ east: 21, north: 6 }, near)).toEqual({ east: 21, north: 6 });
    expect(agreed({ east: -30, north: 25 }, near)!.east).toBeGreaterThan(18);
    expect(agreed(null, near)!.north).toBeCloseTo(5, 0);
    expect(agreed({ east: 7, north: 8 }, [])).toEqual({ east: 7, north: 8 });
    expect(agreed(null, [])).toBeNull();
    // Nobody agrees: the storms stand still.
    expect(agreed({ east: -20, north: 5 }, [{ east: 20, north: 5 }, { east: 21, north: 6 }])).toBeNull();
    expect(agreed(null, [{ east: 20, north: 0 }, { east: -5, north: 15 }, { east: 0, north: -20 }])).toBeNull();
  });
});
