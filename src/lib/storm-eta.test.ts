import { describe, expect, it } from "vitest";
import type { StormCell } from "./feeds/storm-cells";
import { bearingDeg, destination, haversineKm } from "./geo";
import { oneEach } from "./one-each";
import { cellsNear, CORRIDOR_KM, incomingStorms, overCells, PASS_KM, passingStorms, overhead, turningStorms, type IncomingStorm, type StormEtaResponse } from "./storm-eta";
import { stormPosition } from "./storm-position";

/** No official warning at any storm. */
const NONE = { inside: () => false, clear: () => true };

const SCAN = "2023-04-20T00:27:00Z";
const HOME = { lat: 35.2226, lon: -97.4395 };
/** Moving east at 26 kt (48 km/h), 17 km west of home when the radar saw it. */
const at = destination(HOME, 270, 17);
const cell = { id: "TLX-A0", radar: "TLX", stormId: "A0", ...at, time: SCAN, motion: { fromDeg: 270, speedKt: 26 }, tvs: "TVS", meso: 7, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 68 } as unknown as StormCell;

describe("incomingStorms", () => {
  it("gives the distance and the arrival from the same moment, however old the scan is", () => {
    const now = Date.parse(SCAN);
    const [fresh] = incomingStorms([cell], HOME, now, NONE);
    expect(fresh!.distanceKm).toBeCloseTo(17, 0);
    expect(fresh!.etaMin).toBe(21);
    // Eight minutes on it has covered 6.4 km.
    const [later] = incomingStorms([cell], HOME, now + 8 * 60_000, NONE);
    expect(later!.distanceKm).toBeCloseTo(10.6, 0);
    expect(later!.etaMin).toBe(13);
    expect(later!.distanceKm / later!.etaMin).toBeCloseTo((26 * 1.852) / 60, 1);
    expect([later!.lat, later!.lon]).toEqual([at.lat, at.lon]);
  });
});

/** A rotating cell on 19 April 2023, moving east-northeast south of Norman. */
const rotation = {
  id: "TLX-H1", radar: "TLX", stormId: "H1", lat: 35.075, lon: -97.648, time: SCAN, motion: { fromDeg: 256, speedKt: 26 }, tvs: "TVS", meso: 9, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 66, topKft: 45,
} as unknown as StormCell;
const NOW = Date.parse(SCAN) + 8 * 60_000;
/** A cell heading east that will pass `km` to the side of home (positive: south of it), `west` km out at the scan. */
const abeam = (km: number, west: number, extra: Partial<StormCell> = {}): StormCell => {
  const beside = destination(HOME, km >= 0 ? 180 : 0, Math.abs(km));
  // Back along its own track, so it really comes closest there.
  return { ...rotation, ...destination(beside, 270, west), motion: { fromDeg: 270, speedKt: 26 }, ...extra } as StormCell;
};

describe("passingStorms", () => {
  it("says when, how far off and on which side a rotating storm goes by, moved on to now", () => {
    const [p] = passingStorms([rotation], HOME, NOW, NONE);
    expect(p!.passesInMin).toBeGreaterThanOrEqual(18);
    expect(p!.passesInMin).toBeLessThanOrEqual(22);
    expect(p!.passesAt).toBeCloseTo(NOW + p!.passesInMin * 60_000, -5);
    // About 7 miles, to the south.
    expect(p!.closestKm / 1.609).toBeCloseTo(7, 0);
    expect(p!.sideDeg).toBeGreaterThan(135);
    expect(p!.sideDeg).toBeLessThan(200);
    // 12 miles off now, less than where the radar saw it.
    expect(p!.distanceKm / 1.609).toBeCloseTo(12, 0);
    expect(p!.distanceKm).toBeLessThan(haversineKm(HOME, rotation));
    expect([p!.lat, p!.lon]).toEqual([rotation.lat, rotation.lon]);
  });

  it("gives the same moment and distance however old the scan is", () => {
    const a = passingStorms([rotation], HOME, Date.parse(SCAN), NONE)[0]!;
    const b = passingStorms([rotation], HOME, NOW, NONE)[0]!;
    expect(Math.abs(a.passesAt - b.passesAt)).toBeLessThan(30_000);
    expect(a.closestKm).toBeCloseTo(b.closestKm, 0);
    expect(a.passesInMin - b.passesInMin).toBe(8);
  });

  it("knows north from south", () => {
    const side = (km: number) => passingStorms([abeam(km, 25)], HOME, Date.parse(SCAN), NONE)[0]!.sideDeg;
    expect(Math.abs(side(12) - 180)).toBeLessThan(3);
    expect(Math.min(side(-12), 360 - side(-12))).toBeLessThan(3);
  });

  it("is only for rotation: a tornado signature or a mesocyclone", () => {
    const at = Date.parse(SCAN);
    expect(passingStorms([abeam(12, 25, { tvs: null, meso: 5 })], HOME, at, NONE)).toHaveLength(1);
    expect(passingStorms([abeam(12, 25, { tvs: null, meso: 4 })], HOME, at, NONE)).toHaveLength(0);
    expect(passingStorms([abeam(12, 25, { tvs: null, meso: null })], HOME, at, NONE)).toHaveLength(0);
    expect(passingStorms([abeam(12, 25, { tvs: "ETVS" as StormCell["tvs"], meso: null })], HOME, at, NONE)[0]!.level).toBe(4);
  });

  it("leaves out storms too far off, gone by, not moving or more than an hour away", () => {
    const at = Date.parse(SCAN);
    const none = (c: StormCell) => expect(passingStorms([c], HOME, at, NONE)).toEqual([]);
    none(abeam(PASS_KM + 1, 25));
    none(abeam(12, -5));
    none(abeam(12, 60));
    none({ ...rotation, motion: null } as StormCell);
    none({ ...rotation, motion: { fromDeg: 256, speedKt: 0 } } as StormCell);
    // Went by while the answer was on its way.
    expect(passingStorms([rotation], HOME, NOW + 45 * 60_000, NONE)).toEqual([]);
  });

  it("never lists a storm in both, whatever its course", () => {
    let passing = 0;
    let arriving = 0;
    for (let i = 0; i < 400; i++) {
      // Spread over every distance, direction and heading, without randomness.
      const from = (i * 47) % 360;
      const c = { ...rotation, id: `C${i}`, ...destination(HOME, from, 5 + (i % 45)), motion: { fromDeg: (from + ((i * 7) % 61) - 30 + 360) % 360, speedKt: 5 + (i % 50) } } as StormCell;
      const now = Date.parse(SCAN) + (i % 20) * 60_000;
      const a = incomingStorms([c], HOME, now, NONE, 99);
      const p = passingStorms([c], HOME, now, NONE, 99);
      expect(a.length + p.length).toBeLessThanOrEqual(1);
      arriving += a.length;
      passing += p.length;
      for (const s of p) {
        expect(s.closestKm).toBeGreaterThan(CORRIDOR_KM - 0.1);
        expect(s.closestKm).toBeLessThanOrEqual(PASS_KM + 0.1);
        expect(s.passesAt).toBeGreaterThanOrEqual(now);
        expect(s.closestKm).toBeLessThanOrEqual(s.distanceKm + 0.1);
      }
    }
    expect(passing).toBeGreaterThan(20);
    expect(arriving).toBeGreaterThan(20);
  });

  it("doesn't change the arriving list when it's crowded, soonest first and at most three", () => {
    const many = [30, 20, 25, 15].map((w, i) => abeam(12, w, { id: `P${i}` }));
    const at = Date.parse(SCAN);
    expect(passingStorms(many, HOME, at, NONE).map((s) => s.id)).toEqual(["P3", "P1", "P2"]);
    expect(incomingStorms(many, HOME, at, NONE)).toEqual([]);
    expect(incomingStorms([...many, cell], HOME, at, NONE)).toEqual(incomingStorms([cell], HOME, at, NONE));
  });
});

describe("more storms than an answer holds", () => {
  const at = Date.parse(SCAN);
  const plain = (west: number, id: string) => ({ ...cell, ...destination(HOME, 270, west), id, tvs: null, meso: null, maxHailIn: 0, severeHailProb: 0, maxDbz: 52 }) as StormCell;
  const six = [8, 10, 12, 14, 16, 18].map((km, i) => plain(km, `A${i}`));
  const TVS = { ...cell, ...destination(HOME, 270, 24), id: "T", maxDbz: 65 } as StormCell;
  it("keeps the dangerous one behind them, and the next one to come", () => {
    const ids = (cells: StormCell[], limit?: number) => incomingStorms(cells, HOME, at, NONE, limit).map((s) => s.id);
    expect(ids(six)).toEqual(["A0", "A1", "A2", "A3", "A4"]);
    expect(ids([...six, TVS])).toEqual(["A0", "A1", "A2", "A3", "T"]);
    expect(ids([TVS, ...six], 2)).toEqual(["A0", "T"]);
    expect(ids([...six, { ...TVS, id: "H", tvs: null, meso: null }])).toEqual(["A0", "A1", "A2", "A3", "H"]);
  });
  it("does so for those that pass", () => {
    const pass = (west: number, id: string, more: Partial<StormCell>) => abeam(12, west, { id, topKft: 45, ...more });
    const many = [pass(15, "P0", { tvs: null }), pass(18, "P1", { tvs: null }), pass(21, "P2", { tvs: null }), pass(30, "T", {})];
    expect(passingStorms(many, HOME, at, NONE).map((s) => s.id)).toEqual(["P0", "P1", "T"]);
  });
});

describe("the /api/storm-eta answer", () => {
  it("keeps every field older apps read, in storms, exactly as it was", () => {
    const s = incomingStorms([cell], HOME, Date.parse(SCAN), NONE)[0]!;
    expect(Object.keys(s).filter((k) => k !== "unwarned").sort()).toEqual(["arrivesAt", "distanceKm", "etaMin", "headingDeg", "id", "lat", "level", "lon", "maxDbz", "maxHailIn", "meso", "radar", "speedKt", "stormId", "tvs"]);
    // An answer from an older server, or a saved one, has no `passing`.
    const old: StormEtaResponse = { storms: [s], updated: SCAN };
    expect(old.passing ?? []).toEqual([]);
  });
});

describe("stormPosition", () => {
  it("moves an arriving storm on from an answer that's minutes old", () => {
    const at = Date.parse(SCAN);
    const s = incomingStorms([cell], HOME, at, NONE)[0]!;
    expect(stormPosition(s, HOME, at).distanceKm).toBeCloseTo(17, 0);
    const later = stormPosition(s, HOME, at + 8 * 60_000);
    expect(later.distanceKm).toBeCloseTo(incomingStorms([cell], HOME, at + 8 * 60_000, NONE)[0]!.distanceKm, 0);
    expect(Math.abs(later.bearingDeg - 270)).toBeLessThan(2);
    // On top of the place when it's due, and past it after.
    expect(stormPosition(s, HOME, s.arrivesAt).distanceKm).toBeLessThan(0.5);
    expect(Math.abs(stormPosition(s, HOME, s.arrivesAt + 10 * 60_000).bearingDeg - 90)).toBeLessThan(5);
  });
  it("puts a passing storm where it will be closest at that moment", () => {
    const p = passingStorms([rotation], HOME, NOW, NONE)[0]!;
    const now = stormPosition(p, HOME, NOW);
    expect(now.distanceKm).toBeCloseTo(p.distanceKm, 0);
    expect(now.bearingDeg).toBeGreaterThan(200);
    expect(now.bearingDeg).toBeLessThan(250);
    const closest = stormPosition(p, HOME, p.passesAt);
    expect(closest.distanceKm).toBeCloseTo(p.closestKm, 0);
    expect(Math.abs(closest.bearingDeg - p.sideDeg)).toBeLessThan(4);
  });
  it("stands still for a storm that isn't moving", () => {
    const s = { ...incomingStorms([cell], HOME, Date.parse(SCAN), NONE)[0]!, speedKt: 0 } as IncomingStorm;
    expect(Number.isFinite(stormPosition(s, HOME, Date.parse(SCAN)).distanceKm)).toBe(true);
    expect(bearingDeg(HOME, stormPosition(s, HOME, Date.parse(SCAN)))).not.toBeNaN();
  });
});

describe("a storm that is here", () => {
  // 17 km west, moving east at 26 kt: overhead some 21 minutes after the scan.
  const minutes = (min: number, c = cell) => overhead([c], HOME, Date.parse(SCAN) + min * 60_000).over;
  it("is over the place from where it has moved to since the scan", () => {
    expect([0, 10, 17].map((m) => minutes(m))).toEqual([undefined, undefined, Date.parse(SCAN)]);
  });
  it("isn't a weak one, nor one nobody has seen for a while", () => {
    const here = { ...cell, ...HOME };
    expect(minutes(0, here)).toBe(Date.parse(SCAN));
    expect(minutes(0, { ...here, tvs: null, meso: null, maxHailIn: 0, severeHailProb: 0, maxDbz: 40 })).toBeUndefined();
    expect(minutes(30, { ...here, motion: null })).toBeUndefined();
  });
});

describe("a storm that two radars list", () => {
  const now = Date.parse(SCAN) + 4 * 60_000;
  const entry = (radar: string, km: number, o: Partial<StormCell> = {}, dir = 0): StormCell => ({ ...cell, id: `${radar}-1`, radar, tvs: null, meso: null, maxHailIn: 1, ...destination(at, dir, km), ...o });
  const come = (...cells: StormCell[]) => incomingStorms(cells, HOME, now, NONE);

  it("is one, by the soonest entry's track, with the danger and the largest hail of all", () => {
    // Rain 12 km away by one radar, the core with rotation 19 km away by the other.
    const [rain, core] = [entry("AAA", 0, { ...destination(HOME, 270, 12 + 3.2) }), entry("BBB", 0, { ...destination(HOME, 270, 19 + 3.2), meso: 8, topKft: 45 })];
    const alone = [rain, core].map((c) => come(c)[0]!.etaMin);
    expect(alone[1]! - alone[0]!).toBeGreaterThan(5);
    expect(come(rain, core)).toEqual([expect.objectContaining({ id: "AAA-1", etaMin: alone[0], level: 3, meso: 8, also: ["BBB-1"] })]);
    // However they lie: never later than by the soonest alone, and never less dangerous.
    for (let k = 0; k < 400; k++) {
      const spot = destination(HOME, (k * 37) % 360, 8 + ((k * 7) % 45));
      const way = (k * 37 + ((k * 11) % 50) - 25 + 360) % 360;
      const two = [0, 1].map((i) => ({ ...entry(["AAA", "BBB"][i]!, 0), ...(i ? destination(spot, (k * 71) % 360, (k * 3) % 8) : spot), motion: { fromDeg: (way + i * ((k * 5) % 30)) % 360, speedKt: 20 + ((k * (3 + i)) % 25) }, tvs: (k + i) % 3 ? null : ("TVS" as const) }));
      const [one, each] = [come(...two), two.flatMap((c) => come(c))];
      if (!each.length) continue;
      expect(Math.min(...one.map((s) => s.etaMin)), `${k}`).toBe(Math.min(...each.map((s) => s.etaMin)));
      expect(Math.max(...one.map((s) => s.level)), `${k}`).toBeGreaterThanOrEqual(Math.max(...each.map((s) => s.level)));
    }
  });

  it("is one of three", () => {
    const [s, ...rest] = come(entry("TLX", 0), entry("INX", 4, { tvs: "TVS", maxHailIn: null, topKft: 45 }), entry("VNX", 3, { maxHailIn: 2.5 }, 180));
    expect(rest).toEqual([]);
    expect(s).toMatchObject({ tvs: "TVS", level: 4, maxHailIn: 2.5 });
    expect([s!.id, ...s!.also!].sort()).toEqual(["INX-1", "TLX-1", "VNX-1"]);
    expect(come(entry("TLX", 0))[0]).not.toHaveProperty("also");
  });

  it("is judged at one moment, however far apart the scans are", () => {
    // Seen 8 minutes earlier: 6.4 km further back on the same track.
    const earlier = { ...entry("INX", 0), ...destination(at, 270, 6.4), time: new Date(Date.parse(SCAN) - 8 * 60_000).toISOString() };
    expect(come(entry("TLX", 0), earlier)).toHaveLength(1);
    // As far apart at the same moment, both from now: with 10 km more they are two.
    expect(come(entry("TLX", 0), { ...earlier, ...destination(at, 270, 16.4) })).toHaveLength(2);
  });

  it("stays two where they are two", () => {
    // Too far apart, going different ways, or told apart by one of the radars.
    expect(come(entry("TLX", 0), entry("INX", 9))).toHaveLength(2);
    for (const [fromDeg, n] of [[320, 2], [310, 1], [null, 1]] as const) expect(oneEach([entry("TLX", 0), entry("INX", 4, { motion: fromDeg && { fromDeg, speedKt: 26 }, time: new Date(now).toISOString() })], now), `${fromDeg}`).toHaveLength(n);
    expect(come(entry("TLX", 0), entry("TLX", 4, { id: "TLX-2" }))).toHaveLength(2);
    const three = come(entry("TLX", 0), entry("TLX", 6, { id: "TLX-2" }), entry("INX", 5));
    expect(three.map((s) => [s.id, ...(s.also ?? [])].sort().join()).sort()).toEqual(["INX-1,TLX-2", "TLX-1"]);
  });

  it("isn't lost with its weaker entry, nor told twice as arriving and passing", () => {
    // One radar has weak echoes with rotation that isn't told, the other the strong rain.
    const weak = entry("INX", 2, { meso: 7, maxDbz: 40, maxHailIn: 0, severeHailProb: 0 });
    const strong = entry("TLX", 0, { maxDbz: 62, maxHailIn: 0, severeHailProb: 0 });
    expect(come(weak, strong)).toEqual([expect.objectContaining({ level: 0, meso: null, maxDbz: 62 })]);
    // By one radar's track it arrives, by the other's it goes by: it arrives, and its rotation comes along.
    const side = { ...entry("INX", 0, { tvs: "TVS", topKft: 45 }), ...destination(HOME, 270, 17), ...destination(destination(HOME, 180, 12), 270, 17) } as StormCell;
    const near = { ...entry("TLX", 0), ...destination(destination(HOME, 180, 7), 270, 17) } as StormCell;
    expect(come(side, near)).toEqual([expect.objectContaining({ id: "TLX-1", tvs: "TVS", also: ["INX-1"] })]);
    expect(passingStorms([side, near], HOME, now, NONE)).toEqual([]);
    expect(passingStorms([side], HOME, now, NONE)).toHaveLength(1);
  });
});

describe("hail that no radar was near enough to look for", () => {
  const now = Date.parse(SCAN) + 4 * 60_000;
  const far = (id: string, o: Partial<StormCell> = {}) => ({ ...cell, id, radar: id, tvs: null, meso: null, maxHailIn: null, hailProb: null, severeHailProb: null, rangeKm: 260, maxDbz: 62, ...o }) as StormCell;
  it("is told as not known, unless another radar knows", () => {
    expect(incomingStorms([far("AAA")], HOME, now, NONE)).toEqual([expect.objectContaining({ hailUnseen: true, maxHailIn: null, level: 0 })]);
    const [both] = incomingStorms([far("AAA"), far("BBB", { rangeKm: 90, maxHailIn: 0, hailProb: 0, severeHailProb: 0 })], HOME, now, NONE);
    expect(both).not.toHaveProperty("hailUnseen");
  });
  it("doesn't put a strong storm last", () => {
    const weak = Array.from({ length: 6 }, (_, i) => far(`W${i}`, { rangeKm: 90, maxHailIn: 0, hailProb: 20, severeHailProb: 0, maxDbz: 52, ...destination(HOME, i * 40, 17), motion: { fromDeg: i * 40, speedKt: 26 } }));
    const last = far("FAR", { ...destination(HOME, 300, 40), motion: { fromDeg: 300, speedKt: 26 } });
    expect(incomingStorms([...weak, last], HOME, now, NONE).map((s) => s.id)).toContain("FAR");
  });
});

describe("the cells near a place", () => {
  it("give the same as the whole country's", () => {
    // No chance in it: the same places and storms each time.
    let seed = 7;
    const any = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    const now = Date.parse("2026-05-20T21:00:00Z");
    const country = Array.from({ length: 900 }, (_, i) =>
      ({ id: `c${i}`, radar: ["TLX", "FWS", "INX", "SGF"][i % 4]!, stormId: `A${i % 90}`, lat: 28 + any() * 14, lon: -104 + any() * 22, time: new Date(now - any() * 25 * 60_000).toISOString(), severeHailProb: any() * 100, hailProb: 80, maxHailIn: any() * 3, maxDbz: 40 + any() * 30, maxDbzHeightKft: 20, topKft: 45, vil: 40, tvs: i % 40 ? "NONE" : "TVS", meso: i % 9 ? null : 5, motion: i % 11 ? { fromDeg: any() * 360, speedKt: any() * 90 } : null }) as unknown as StormCell);
    const all = { inside: () => false, clear: () => true };
    let some = 0;
    for (let i = 0; i < 300; i++) {
      const at = { lat: 29 + any() * 12, lon: -102 + any() * 18 };
      const near = cellsNear(country, at);
      const says = (cells: readonly StormCell[]) => [incomingStorms(cells, at, now, all), passingStorms(cells, at, now, all), turningStorms(cells, at, now, all), overhead(cells, at, now), overCells(cells, at, now)];
      expect(says(near)).toEqual(says(country));
      some += incomingStorms(near, at, now, all).length;
    }
    expect(some).toBeGreaterThan(50);
    expect(cellsNear(country, { lat: 21.3, lon: -157.9 })).toEqual([]);
  });

  it("reach over the date line", () => {
    const cell = { lat: 52, lon: -179.5 } as unknown as StormCell;
    expect(cellsNear([cell], { lat: 52, lon: 179.5 })).toEqual([cell]);
  });
});
