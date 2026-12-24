import { describe, expect, it } from "vitest";
import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { HIDDEN } from "@/lib/radar/joined";
import { withoutFarms } from "./farms";
import type { Planes } from "./forecast";
import { CLASSES, levelOf, product, SCAN, TOPS, type Echo } from "./fixtures/level3";
import { CELLS, echoOf, evidenceOf, KMS, likely, type Forest, type Look } from "./likely";
import { goesOn, melts, withoutShine } from "./melting";
import { cutJudged } from "./pack";
import { judge, PER_KM, QUARTERS, type Model } from "./rain";
import { evenOut } from "./smooth";
import type { Table } from "./tables";

const PLANE = 720 * KMS;
const table = (change: Partial<Table> = {}): Table => ({
  hidden: new Uint8Array(PLANE),
  cut: new Uint8Array(PLANE),
  often: new Uint8Array(PLANE),
  strong: new Uint8Array(PLANE),
  usual: new Uint8Array(PLANE),
  oftenAbove: new Uint8Array(PLANE),
  ground: new Int16Array(CELLS),
  ...change,
});
/** A plane of a table that is `value` in a patch. */
const patch = (az: number, km: number, value: number, wide = 6) => {
  const p = new Uint8Array(PLANE);
  for (let d = (az - wide) * 2; d < (az + wide) * 2; d++) for (let k = km - wide; k < km + wide; k++) p[d * KMS + k] = value;
  return p;
};

/** One question: rain from a value on. */
const tree = (feature: string, from: number): Forest => ({
  ...{ features: [feature], base: 0, roots: [0], f: [0, -1, -1], t: [from, -5, 5], l: [1, 0, 0], r: [2, 0, 0], m: [1, 0, 0] },
  ...{ from: 0.5, weak: 0.5, weakNearRain: 0.999 },
  lift: new Array<number>(2001).fill(5),
});
const always: Forest = { ...tree("km", -1) };
const never: Forest = { ...tree("km", 1e9) };
const model = (withForecast: Forest, without: Forest): Model => ({ withForecast, without });
const NOTHING_EXPECTED: Planes = { rainHere: new Uint8Array(1799 * 1059) };

const near = (az: number, km: number, a: number, k: number, wide: number) => Math.abs(az - a) * ((k * Math.PI) / 180) < wide && Math.abs(km - k) < wide;
const scan = (echo: Echo, elevation = 0.5): Level3Product => ({ ...product(SCAN, echo), lat: 38, lon: -95, elevation });
const look = (lowest: Echo, above: Echo | null = null, rest: Partial<Look> = {}): Look => ({
  ...{ scan: scan(lowest), classes: null, alike: null, tops: null, above: above && scan(above, 1.3), aboveClasses: null },
  ...rest,
});
const at = (v: Float32Array, az: number, km: number) => v[Math.floor(az * 2) * QUARTERS + Math.floor(km * PER_KM)]!;
const judged = (l: Look, t = table(), m = model(always, always), planes: Planes | null = null) => judge(l, [null, l.above, null, null, null], t, planes, m);

describe("the trees", () => {
  it("ask what they're told to, and know when something isn't known", () => {
    const x = { a: new Float32Array(CELLS).fill(3), b: new Float32Array(CELLS).fill(NaN) };
    const ask = new Uint8Array(CELLS);
    ask[7] = 1;
    expect(likely(tree("a", 2), x, ask)[7]).toBeCloseTo(0.993, 2);
    expect(likely(tree("a", 4), x, ask)[7]).toBeCloseTo(0.0067, 3);
    // m = 1: what isn't known goes left.
    expect(likely(tree("b", 2), x, ask)[7]).toBeCloseTo(0.0067, 3);
    expect(likely(tree("gone", 2), x, ask)[7]).toBeCloseTo(0.0067, 3);
    expect(likely(tree("a", 2), x, ask)[8]).toBe(0);
  });

  it("are given the echo and its surroundings", () => {
    const l = look((az, km) => (near(az, km, 90, 60, 5) ? levelOf(30) : 0), null, { classes: product(CLASSES, (az, km) => (near(az, km, 90, 60, 5) ? 60 : 0)), tops: product(TOPS, (az, km) => (near(az, km, 90, 60, 5) ? 32 : 0)) });
    const x = evidenceOf(l, echoOf(l.scan));
    const i = 90 * KMS + 60;
    expect(x.v![i]).toBe(30);
    expect(x.m1![i]).toBeCloseTo(30, 0);
    expect(x.m30![i]).toBeLessThan(-5);
    expect(x.f15_4![i]).toBeCloseTo(1, 1);
    expect(x.topx4![i]).toBe(30);
    expect(x.rain12![i]).toBeGreaterThan(0.1);
    expect(x.v![270 * KMS + 60]).toBe(-99);
    expect(x.topx12![270 * KMS + 60]).toBe(0);
    expect(x.cc4).toBeUndefined();
  });
});

describe("the forecast's say", () => {
  const storm = (dbz: number): Echo => (az, km) => (near(az, km, 90, 60, 5) ? levelOf(dbz) : 0);
  it("can take weak echo away, but never a storm it didn't expect", () => {
    const m = model(never, always);
    expect(at(judged(look(storm(12)), table(), m, NOTHING_EXPECTED).dbz, 90, 60)).toBe(-99);
    expect(at(judged(look(storm(16)), table(), m, NOTHING_EXPECTED).dbz, 90, 60)).toBe(16);
    expect(at(judged(look(storm(55)), table(), m, NOTHING_EXPECTED).dbz, 90, 60)).toBe(55);
    // Birds and clutter: neither of the two takes them for rain.
    expect(at(judged(look(storm(30)), table(), model(never, never), NOTHING_EXPECTED).dbz, 90, 60)).toBe(-99);
  });
  it("nor the trees' own: nothing hides a tall storm, also over a wind farm", () => {
    const all: Partial<Look> = { tops: product(TOPS, (az, km) => (near(az, km, 90, 60, 5) ? 42 : 0)) };
    const farm = table({ often: patch(90, 60, 90), strong: patch(90, 60, 80) });
    const hidden = model(never, never);
    expect(at(judged(look(storm(52), storm(48), all), farm, hidden, NOTHING_EXPECTED).dbz, 90, 60)).toBe(52);
    // A wind farm by itself has nothing above it; birds have, but no such top.
    expect(at(judged(look(storm(52), () => 0, all), farm, hidden, NOTHING_EXPECTED).dbz, 90, 60)).toBe(-99);
    expect(at(judged(look(storm(30), storm(30)), farm, hidden, NOTHING_EXPECTED).dbz, 90, 60)).toBe(-99);
  });
  it("draws weak echo only away from stronger rain, so storms have no halo", () => {
    const snow = judged(look((az, km) => (near(az, km, 90, 60, 12) ? levelOf(2) : 0)));
    expect(at(snow.dbz, 90, 60)).toBe(5);
    const halo = judged(look((az, km) => (near(az, km, 90, 60, 8) ? levelOf(45) : near(az, km, 90, 60, 12) ? levelOf(2) : 0)));
    expect(at(halo.dbz, 90, 60)).toBe(45);
    expect(at(halo.dbz, 90, 70.5)).toBe(-99);
  });
  it("counts alone where something echoes in any weather", () => {
    expect(at(judged(look(storm(30)), table({ often: patch(90, 60, 60) }), model(never, always), NOTHING_EXPECTED).dbz, 90, 60)).toBe(-99);
  });
  it("isn't needed", () => {
    expect(at(judged(look(storm(12)), table(), model(never, always), null).dbz, 90, 60)).toBe(12);
  });
});

describe("mountains", () => {
  it("are passed by the next beam that's free, and nothing is said where none is", () => {
    const hidden = patch(90, 60, 0b000001, 10);
    for (let i = 0; i < PLANE; i++) if (i >= 400 * KMS && i < 440 * KMS && i % KMS > 50) hidden[i] = 0b111111;
    const l = look((az, km) => (near(az, km, 90, 60, 20) ? levelOf(10) : 0), (az, km) => (near(az, km, 90, 60, 20) ? levelOf(33) : 0));
    const j = judged(l, table({ hidden }));
    expect(at(j.dbz, 90, 60)).toBe(33);
    expect(at(j.dbz, 90, 75)).toBe(10);
    expect(at(j.dbz, 210, 80)).toBeNaN();
    const piece = cutJudged({ site: "TOP", time: 0, area: 1 }, l.scan, j.dbz, new Float32Array(720).fill(150));
    expect(piece.data[90 * 2 * piece.nGates + 60 * PER_KM]).toBe(levelOf(33));
    expect(piece.data[210 * 2 * piece.nGates + 80 * PER_KM]).toBe(HIDDEN);
    expect(piece.data[300 * 2 * piece.nGates + 80 * PER_KM]).toBe(0);
  });
  it("can't hide a storm from the one beam that gets past them", () => {
    // The next beam (1.3 degrees) is behind them as well, and the trees say no.
    const storm: Echo = (az, km) => (near(az, km, 90, 60, 5) ? levelOf(56) : 0);
    const t = table({ hidden: patch(90, 60, 0b000111, 10) });
    const high = scan(storm, 1.8);
    const l = look(() => 0, () => 0, { tops: product(TOPS, (az, km) => (near(az, km, 90, 60, 10) ? 46 : 0)) });
    expect(at(judge(l, [null, l.above, high, null, null], t, null, model(never, never)).dbz, 90, 60)).toBe(56);
    expect(at(judge({ ...l, tops: null }, [null, l.above, high, null, null], t, null, model(never, never)).dbz, 90, 60)).toBe(-99);
  });
  it("leave places to NOAA's map where the beam past them is too high to tell", () => {
    // 2.4 degrees is under 5 km high at 100 km, and over it at 140.
    const t = table({ hidden: new Uint8Array(PLANE).fill(0b001111) });
    const l = look(() => 0);
    const j = judge(l, [null, null, null, scan(() => levelOf(20), 2.4), null], t, null, model(always, always));
    expect(at(j.dbz, 90, 90)).toBe(20);
    expect(at(j.dbz, 90, 140)).toBeNaN();
    // Above the ground, not above the sea.
    const plateau = new Int16Array(CELLS);
    plateau.fill(3000, 180 * KMS, 200 * KMS);
    const west = judge(l, [null, null, null, scan(() => levelOf(20), 2.4), null], { ...t, ground: plateau }, null, model(always, always));
    expect(at(west.dbz, 190, 140)).toBe(20);
    expect(at(west.dbz, 210, 140)).toBeNaN();
    // The lowest beam itself is never too high.
    expect(at(judged(look(() => levelOf(20))).dbz, 90, 240)).toBe(20);
  });
});

describe("a radar that shows the ground", () => {
  const alike = (value: number) => ({ alike: { ...product(SCAN, () => 140), table: new Float32Array(256).fill(value) } });
  const hills: Echo = (az, km) => (km > 20 && km < 80 && az % 3 < 1.5 ? levelOf(48) : 0);
  it("says nothing at all, and NOAA's map shows", () => {
    const j = judged(look(hills, hills, alike(0.6)));
    expect(j.dbz.every(Number.isNaN)).toBe(true);
  });
  it("isn't one with storms, nor with a farm or a tornado's debris", () => {
    expect(at(judged(look(hills, hills, alike(0.97))).dbz, 90, 60)).toBe(48);
    const debris: Echo = (az, km) => (near(az, km, 90, 60, 8) ? levelOf(55) : 0);
    expect(at(judged(look(debris, debris, alike(0.6))).dbz, 90, 60)).toBe(55);
    // Nobody asked for the correlation, or it didn't come.
    expect(at(judged(look(hills, hills)).dbz, 90, 60)).toBe(48);
  });
});

describe("the melting layer", () => {
  it("is where the beam is a little under the 0 degree level, the drops look mixed and nothing is tall", () => {
    expect(melts(-0.5, 0.94, 19)).toBe(1);
    // Rain under it, snow over it, and nobody knows.
    expect(melts(-2, 0.94, 19)).toBe(0);
    expect(melts(1, 0.94, 19)).toBe(0);
    expect(melts(NaN, 0.94, 19)).toBe(0);
    // A tall storm is one at any height.
    expect(melts(-0.5, 0.94, 36)).toBe(0);
    expect(melts(-0.5, 0.94, 36, 45)).toBe(0);
    // Not under high clouds with little snow above it.
    expect(melts(-0.5, 0.94, 36, 23)).toBe(1);
    expect(melts(-0.5, 0.94, 36, 32)).toBeCloseTo(0.5);
    expect(melts(-0.5, 0.99, 24)).toBeCloseTo(0.35);
    expect(melts(-0.5, 0.99, 15)).toBeCloseTo(0.85);
  });
  it("isn't a low storm, whose core stands out in the next beam as well", () => {
    // Greenville-Spartanburg on December 10, 2026: a tornado under a top of 18,000 ft.
    expect(goesOn(53, 24, 0.51)).toBe(1);
    expect(goesOn(38, 24, 0.51)).toBe(1);
    // Snow over the layer, even for miles; and the next beam in the layer too.
    expect(goesOn(34, 30, 1)).toBe(0);
    expect(goesOn(45, 41, -0.5)).toBe(0);
    expect(goesOn(20, 3, 1)).toBe(0);
    const zero: Planes = { ...NOTHING_EXPECTED, zero: new Uint8Array(1799 * 1059).fill(1.5 / 0.025) };
    const low = { alike: { ...product(SCAN, () => 140), table: new Float32Array(256).fill(0.94) }, tops: product(TOPS, () => 20) };
    const core = (dbz: number, around: number, size: number): Echo => (az, km) => levelOf(near(az, km, 90, 90, size) ? dbz : around);
    const shown = (scan: Echo, above: Echo) => at(((j) => withoutShine(Float32Array.from(j.dbz), j))(judged(look(scan, above, low), table(), model(always, always), zero)), 90, 90);
    expect(shown(core(52, 25, 4), core(45, 15, 4))).toBe(52);
    expect(shown(core(52, 40, 4), core(26, 24, 4))).toBeLessThan(46);
    // Hail and debris, whatever is above.
    expect(shown(core(62, 40, 4), core(26, 24, 4))).toBe(62);
  });
  it("shines less, and nothing else changes", () => {
    // The lowest beam is about 1 km up at 90 km: 0 degrees at 1.5 km, and 5 km up in the other forecast.
    const zero = (km: number): Planes => ({ ...NOTHING_EXPECTED, zero: new Uint8Array(1799 * 1059).fill(km / 0.025) });
    const top = (kft: number) => ({ alike: { ...product(SCAN, () => 140), table: new Float32Array(256).fill(0.94) }, tops: product(TOPS, () => kft + 2) });
    const shine = (planes: Planes | null, kft: number, dbz: number) => {
      const j = judged(look(() => levelOf(dbz), null, top(kft)), table(), model(always, always), planes);
      return at(withoutShine(Float32Array.from(j.dbz), j), 90, 90);
    };
    expect(shine(zero(1.5), 19, 45)).toBeCloseTo(39, 0);
    expect(shine(zero(1.5), 19, 30)).toBeCloseTo(27.9, 0);
    expect(shine(zero(1.5), 19, 24)).toBe(24);
    expect(shine(zero(1.5), 19, 10)).toBe(10);
    expect(shine(zero(1.5), 45, 45)).toBe(45);
    expect(shine(zero(5), 19, 45)).toBe(45);
    expect(shine(zero(0), 19, 45)).toBe(45);
    expect(shine(null, 19, 45)).toBe(45);
    // High clouds: with a storm in the next beam it stays, with a little snow there it's the layer, and without that beam nobody knows.
    const high = (above: Echo | null) => at(((j) => withoutShine(Float32Array.from(j.dbz), j))(judged(look(() => levelOf(45), above, top(33)), table(), model(always, always), zero(1.5))), 90, 90);
    expect([high(() => levelOf(44)), high(null), high(() => 0)]).toEqual([45, 45, 45]);
    expect(high(() => levelOf(22))).toBeCloseTo(39, 0);
    // Past the forecast's edge, southwest of Cuba, the level is the one at the edge.
    const far = { ...look(() => levelOf(45), null, top(19)) };
    const j = judged({ ...far, scan: { ...far.scan, lat: 19, lon: -85 } }, table(), model(always, always), zero(1.5));
    expect(at(withoutShine(Float32Array.from(j.dbz), j), 90, 90)).toBeCloseTo(39, 0);
    // Nobody knows: 255.
    expect(shine({ ...NOTHING_EXPECTED, zero: new Uint8Array(1799 * 1059).fill(255) }, 19, 45)).toBe(45);
  });
});

describe("wind farms", () => {
  const farm: Echo = (az, km) => (near(az, km, 90, 60, 3) ? levelOf(64) : 0);
  const strong = patch(90, 60, 80, 4);
  it("aren't storms: nothing is above them", () => {
    const j = judged(look(farm, () => 0), table({ strong }));
    expect(at(j.dbz, 90, 60)).toBe(64);
    expect(at(withoutFarms(j), 90, 60)).toBeLessThanOrEqual(10);
  });
  it("look like the rain around them when it rains", () => {
    const rain = levelOf(24);
    const j = judged(look((az, km) => Math.max(rain, farm(az, km)), () => rain), table({ strong }));
    expect(at(withoutFarms(j), 90, 60)).toBe(32);
    expect(at(withoutFarms(j), 90, 75)).toBe(24);
  });
  it("aren't everywhere close to a radar, where there's weak echo most of the time", () => {
    const rain: Echo = (_, km) => (km < 100 ? levelOf(33) : 0);
    const j = judged(look(rain, rain), table({ often: new Uint8Array(PLANE).fill(70), oftenAbove: new Uint8Array(PLANE).fill(70) }));
    expect(withoutFarms(j)).toBe(j.dbz);
  });
  it("are left alone where there's nobody to ask", () => {
    const j = judged(look(farm), table({ strong: new Uint8Array(PLANE).fill(70) }));
    expect(at(withoutFarms(j), 90, 60)).toBe(64);
  });
  it("don't hide a storm that goes over them", () => {
    const storm: Echo = (az, km) => (near(az, km, 90, 60, 8) ? levelOf(58) : 0);
    const j = judged(look((az, km) => Math.max(storm(az, km), farm(az, km)), storm), table({ strong }));
    expect(at(withoutFarms(j), 90, 60)).toBe(64);
  });
  it("aren't hail or a tornado's debris, unlike rain as they are: the storm goes on above", () => {
    // Evansville on February 19, 2026: 67 dBZ beside a tornado report, 42 in the next beam.
    const core: Echo = (az, km) => (near(az, km, 90, 60, 3) ? levelOf(67) : 0);
    const above = (dbz: number): Echo => (az, km) => (near(az, km, 90, 60, 3) ? levelOf(dbz) : 0);
    const unlike = { ...product(SCAN, () => 140), table: new Float32Array(256).fill(0.7) };
    expect(at(withoutFarms(judged(look(core, above(42), { alike: unlike }))), 90, 60)).toBe(67);
    expect(at(withoutFarms(judged(look(core, above(10), { alike: unlike }))), 90, 60)).toBeLessThan(25);
  });
  it("are taken away whole where the radar's classes see no rain around", () => {
    const birds = product(CLASSES, () => 10);
    expect(at(withoutFarms(judged(look(farm, () => 0, { classes: birds }), table({ strong }))), 90, 60)).toBe(-99);
    // Also one no table knows, on a humid morning that bends the beam down to it, with a little echo above.
    expect(withoutFarms(judged(look(farm, (az, km) => (farm(az, km) ? levelOf(28) : 0), { classes: birds, tops: product(TOPS, () => 19) }))).every((v) => v < 6)).toBe(true);
    // The same echo with a storm above it stays.
    expect(at(withoutFarms(judged(look(farm, farm, { classes: birds }), table({ strong }))), 90, 60)).toBe(64);
  });
  it("are found without the table as well, where nothing in them is like rain", () => {
    const alike = (level: number): Level3Product => ({ ...product(SCAN, (az, km) => (near(az, km, 90, 60, 6) ? level : 0)), code: 161, table: Float32Array.from({ length: 256 }, (_, i) => i / 200) });
    const known = judged(look(farm, () => 0, { alike: alike(100) }));
    expect(at(withoutFarms(known), 90, 60)).toBeLessThanOrEqual(10);
    // With rain around it, its drops look more alike.
    expect(at(withoutFarms(judged(look(farm, () => 0, { alike: alike(184) }))), 90, 60)).toBeLessThanOrEqual(10);
    const weak: Echo = (az, km) => (near(az, km, 90, 60, 3) ? levelOf(38) : 0);
    expect(at(withoutFarms(judged(look(weak, () => 0, { alike: alike(184) }))), 90, 60)).toBe(38);
    // Rain and hail are alike: a low storm stays.
    const rain = judged(look(farm, () => 0, { alike: alike(196) }));
    expect(at(withoutFarms(rain), 90, 60)).toBe(64);
  });
});

describe("evening out", () => {
  const field = (echo: (az: number, km: number) => number) => Float32Array.from({ length: 720 * QUARTERS }, (_, i) => echo((Math.floor(i / QUARTERS) + 0.5) / 2, ((i % QUARTERS) + 0.5) / PER_KM));
  it("takes the noise out of weak rain, and adds none where it's dry", () => {
    let seed = 1;
    const noise = field((az, km) => (near(az, km, 90, 60, 12) ? 18 + (((seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647) * 10 - 5) : -99));
    const out = evenOut(noise);
    const spread = (v: Float32Array) => {
      const some = [...v].filter((x, i) => x > -90 && near((Math.floor(i / QUARTERS) + 0.5) / 2, ((i % QUARTERS) + 0.5) / PER_KM, 90, 60, 8));
      const mean = some.reduce((a, b) => a + b, 0) / some.length;
      return Math.sqrt(some.reduce((a, b) => a + (b - mean) ** 2, 0) / some.length);
    };
    expect(spread(noise)).toBeGreaterThan(2.5);
    expect(spread(out)).toBeLessThan(1);
    expect(out.every((v, i) => v > -90 === noise[i]! > -90)).toBe(true);
  });
  it("leaves a core and what's close to it alone", () => {
    const storm = field((az, km) => (near(az, km, 90, 60, 3) ? 55 : near(az, km, 90, 60, 4.5) ? 20 + (Math.round(km * 4) % 3) * 4 : -99));
    expect(evenOut(storm)).toEqual(storm);
  });
  it("keeps a sharp edge between weak and stronger rain", () => {
    const edge = evenOut(field((_, km) => (km < 60 ? 12 : km < 80 ? 30 : -99)));
    expect(at(edge, 90, 59.6)).toBeCloseTo(12);
    expect(at(edge, 90, 60.1)).toBeCloseTo(30);
  });
  it("keeps what no beam sees", () => {
    const v = field(() => 20);
    v[1000] = NaN;
    expect(evenOut(v)[1000]).toBeNaN();
    expect(evenOut(v)[1001]).toBeCloseTo(20);
  });
});
