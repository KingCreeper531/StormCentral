import { describe, expect, it } from "vitest";
import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { LOWEST_LEVEL } from "@/lib/radar/joined";
import { CANT_TELL, clean, IS_WEATHER, movedTops, NOT_WEATHER } from "./clean";
import { cut } from "./pack";
import { CLASSES, levelOf, NO_ECHO, product, realScan, SCAN, TOPS, type Echo } from "./fixtures/level3";

const RAIN = 60;
const BIRDS = 10;
const CLUTTER = 20;
const BIG_DROPS = 80;
/** A top's level in the file: thousands of feet and two. */
const top = (kft: number) => kft + 2;

/** Of the echo of 20 dBZ and more, the share that stays. */
function kept(scan: Level3Product, keep: Uint8Array, from = levelOf(20)): number {
  let all = 0;
  let stays = 0;
  for (let i = 0; i < keep.length; i++) {
    if (scan.data[i]! < from) continue;
    all++;
    stays += keep[i] === IS_WEATHER ? 1 : 0;
  }
  expect(all).toBeGreaterThan(100);
  return stays / all;
}

describe("real scans", () => {
  const share = (name: Parameters<typeof realScan>[0], from?: number) => {
    const { scan, classes, tops } = realScan(name);
    return kept(scan, clean(scan, classes, tops), from);
  };
  it.each(["birds", "clutter", "windfarm"] as const)("%s go", (name) => expect(share(name)).toBe(0));
  it.each(["snow", "hail"] as const)("%s stays", (name) => expect(share(name)).toBeGreaterThan(0.99));
  it("a tornado's debris stays, with the storm around it", () => {
    expect(share("debris")).toBeGreaterThan(0.99);
    expect(share("debris", levelOf(50))).toBe(1);
  });

  it("a clear night's echo from the ground is no storm of 60 dBZ: the tops say so", () => {
    const { scan, classes, tops } = realScan("ridge");
    const keep = clean(scan, classes, tops);
    expect(kept(scan, keep)).toBe(0);
    // NOAA's map has the last word there.
    expect(scan.data.filter((v, i) => v >= levelOf(45) && keep[i] === CANT_TELL).length).toBeGreaterThan(200);
    // Under real tops it would be hail.
    expect(kept(scan, clean(scan, classes, product(TOPS, () => top(30))), levelOf(45))).toBeGreaterThan(0.95);
  });

  it.each(["ring", "slit"] as const)("no black stroke is left around a radar in rain: %s", (name) => {
    const { scan, classes, tops } = realScan(name);
    const keep = clean(scan, classes, tops);
    const G = scan.nGates;
    /** Nothing here, as the map says it. */
    const nothing = (r: number, g: number) => {
      const i = (r % scan.nRadials) * G + g;
      return keep[i] === NOT_WEATHER || (keep[i] === IS_WEATHER && scan.data[i]! < LOWEST_LEVEL);
    };
    let longest = 0;
    for (let g = 8; g < 200; g++) {
      for (let r = 0, n = 0; r < scan.nRadials * 1.5; r++) {
        let from = g;
        let to = g;
        while (to - from < 6 && nothing(r, from)) from--;
        while (to - from < 6 && nothing(r, to)) to++;
        n = from < g && to > g && to - from < 6 ? n + 1 : 0;
        longest = Math.max(longest, (n * 360) / scan.nRadials);
      }
    }
    expect(longest).toBeLessThan(3);
    expect(kept(scan, keep)).toBeGreaterThan(0.95);
  });

  it("clutter goes also under a tall storm, and birds don't stay for want of classes", () => {
    const { scan, classes } = realScan("clutter");
    const storm = product(TOPS, () => top(45));
    expect(kept(scan, clean(scan, classes, storm))).toBeLessThan(0.1);
    const birds = realScan("birds");
    expect(kept(birds.scan, clean(birds.scan, null, birds.tops))).toBe(0);
    expect(kept(birds.scan, clean(birds.scan, null, null))).toBe(0);
  });
});

describe("made-up scans", () => {
  /** A round echo of 25 dBZ, `size` km across, 60 km east of the radar. */
  const patch =
    (size: number, level = levelOf(25)): Echo =>
    (az, km) =>
      Math.hypot(km * Math.sin((az * Math.PI) / 180) - 60, km * Math.cos((az * Math.PI) / 180)) < size / 2 ? level : 0;
  const all = (scan: Level3Product, keep: Uint8Array) => scan.data.every((v, i) => !v || keep[i] === 1);
  const none = (keep: Uint8Array) => keep.every((v) => v !== IS_WEATHER);

  it("big drops are rain among rain, and birds among birds", () => {
    const scan = product(SCAN, patch(20));
    const among = (other: number): Echo => (az, km) => (patch(10)(az, km) ? BIG_DROPS : patch(20)(az, km) ? other : 0);
    const middle = product(SCAN, patch(8));
    const left = (other: number, kft: number) => {
      const keep = clean(scan, product(CLASSES, among(other)), product(TOPS, () => top(kft)));
      return middle.data.every((v, i) => !v || keep[i] === 1);
    };
    expect(left(RAIN, 8)).toBe(true);
    expect(left(BIRDS, 8)).toBe(false);
    // Not one bird in a hundred gets to 14,000 ft.
    expect(left(BIRDS, 15)).toBe(true);
  });

  it("a small patch stays only under a fairly tall top, a large one under any", () => {
    const small = product(SCAN, patch(3));
    const large = product(SCAN, patch(12));
    const classes = product(CLASSES, () => RAIN);
    expect(none(clean(small, classes, product(TOPS, () => top(6))))).toBe(true);
    expect(all(small, clean(small, classes, product(TOPS, () => top(11))))).toBe(true);
    expect(all(large, clean(large, classes, product(TOPS, () => top(6))))).toBe(true);
  });

  it("looks no further out than asked", () => {
    const scan = product(SCAN, (_, km) => (km < 150 ? levelOf(30) : 0));
    const keep = clean(scan, product(CLASSES, () => RAIN), null, 400);
    for (let r = 0; r < scan.nRadials; r += 90) {
      expect(keep[r * scan.nGates + 399]).toBe(1);
      expect(keep[r * scan.nGates + 400]).toBe(0);
    }
  });

  it("rain that the radar's own filter took out isn't known, where there's rain on both sides", () => {
    // Rain of 30 dBZ all around, and next to nothing, that passes for birds and clutter, left from 2 to 12 km out, so many degrees to each side of north.
    const inside = (az: number, km: number, half: number) => km > 2 && km < 12 && Math.min(az, 360 - az) < half;
    const at = (half: number, left: number, rain = 30, dry: (km: number) => boolean = () => false) => {
      const scan = product(SCAN, (az, km) => (km > 60 || km < 2 ? 0 : inside(az, km, half) ? (dry(km) ? 0 : left) : levelOf(rain)));
      const keep = clean(scan, product(CLASSES, (az, km) => (inside(az, km, half) ? (km > 8 ? CLUTTER : BIRDS) : RAIN)), product(TOPS, () => top(6)));
      return (az: number, km: number) => keep[Math.floor((az / 360) * scan.nRadials) * scan.nGates + Math.round((km - scan.firstGateKm) / scan.gateKm)];
    };
    const slit = at(9, levelOf(-5));
    for (const az of [0.2, 4, 356, 359.8]) for (const km of [2.3, 6.5, 8, 10.5]) expect(slit(az, km)).toBe(CANT_TELL);
    expect(slit(20, 8)).toBe(IS_WEATHER);
    expect(slit(0.2, 20)).toBe(IS_WEATHER);
    // Close to the antenna it may be a whole sector.
    expect(at(40, levelOf(-5))(0.2, 3)).toBe(CANT_TELL);
    expect(at(40, levelOf(-5))(0.2, 8)).toBe(CANT_TELL);
    // A few rings of it without any echo are no black arc.
    expect(at(9, levelOf(-5), 30, (km) => km > 6 && km < 7.5)(0.2, 6.8)).toBe(CANT_TELL);
    // A dry gap, a wide one, and one in rain too weak to be sure of.
    expect(at(9, 0)(0.2, 8)).toBe(NOT_WEATHER);
    expect(at(60, levelOf(-5))(0.2, 11)).toBe(NOT_WEATHER);
    expect(at(9, levelOf(-5), 7)(0.2, 8)).toBe(NOT_WEATHER);
  });

  it("echo that was taken out leaves it to NOAA's map, a speck leaves nothing", () => {
    // Light rain that passes for birds is as strong as they are: which of the two it is, this scan can't say.
    const birds = product(CLASSES, () => BIRDS);
    const at = (keep: Uint8Array, scan: Level3Product, km: number, az = 90.2) => keep[Math.floor((az / 360) * scan.nRadials) * scan.nGates + Math.round((km - scan.firstGateKm) / scan.gateKm)];
    const flock = product(SCAN, patch(20));
    const keep = clean(flock, birds, product(TOPS, () => top(6)));
    expect(at(keep, flock, 60)).toBe(CANT_TELL);
    expect(at(keep, flock, 90)).toBe(NOT_WEATHER);
    const speck = product(SCAN, patch(0.8));
    expect(at(clean(speck, birds, product(TOPS, () => top(6))), speck, 60)).toBe(NOT_WEATHER);
    // What stays is weather, right up to it.
    const rain = clean(flock, product(CLASSES, () => RAIN), product(TOPS, () => top(6)));
    expect(all(flock, rain)).toBe(true);
    expect(rain.includes(CANT_TELL)).toBe(false);
  });

  it("light snow stays where the radar says it's snow, and is left to NOAA's map where it's too thin to be shown", () => {
    const SNOW = 40;
    const at = (keep: Uint8Array, km: number) => keep[180 * 1840 + Math.round((km - 0.125) / 0.25)];
    const says = (dbz: number, kind: number) => at(clean(product(SCAN, patch(20, levelOf(dbz))), product(CLASSES, () => kind), product(TOPS, () => top(6))), 60);
    expect(says(2, SNOW)).toBe(IS_WEATHER);
    expect(says(-5, SNOW)).toBe(CANT_TELL);
    // On a clear night there's echo like that everywhere.
    expect(says(-20, SNOW)).toBe(NOT_WEATHER);
    expect(says(2, BIRDS)).toBe(CANT_TELL);
    expect(says(-5, BIRDS)).toBe(NOT_WEATHER);
  });

  it("what a scan can't tell is one whole area, and doesn't come and go with every scan", () => {
    const birds = product(CLASSES, () => BIRDS);
    const low = product(TOPS, () => top(6));
    // Every second place of a flock 20 km across has echo; and one with a little less than is enough.
    const flock = (every: number) => product(SCAN, (az, km) => (patch(20)(az, km) && (Math.floor(az * 2) + Math.floor(km * 4)) % every === 0 ? levelOf(25) : 0));
    const inside = (keep: Uint8Array) => {
      let n = 0;
      let all = 0;
      for (let r = 172; r < 188; r++) for (let g = 224; g < 256; g++, all++) n += keep[r * 1840 + g] === CANT_TELL ? 1 : 0;
      return n / all;
    };
    const half = clean(flock(2), birds, low);
    expect(inside(half)).toBe(1);
    expect(inside(clean(flock(4), birds, low))).toBe(0);
    // The last scan knew that it couldn't tell: this one, with a little less, still can't.
    const end = new Uint16Array(720).fill(400);
    const before = cut({ site: "AAA", time: 1000, area: 1 }, flock(2), half, end, null, true);
    expect(inside(clean(flock(4), birds, low, 400, before))).toBe(1);
    // But it doesn't go on forever by itself.
    expect(inside(clean(product(SCAN, NO_ECHO), birds, low, 400, before))).toBe(0);
  });

  it("an empty scan stays empty", () => {
    expect(none(clean(product(SCAN, NO_ECHO), product(CLASSES, NO_ECHO), product(TOPS, NO_ECHO)))).toBe(true);
  });

  it("tops go along with their storm", () => {
    /** A storm 10 km across, 25 m/s to the east: 5 minutes ago it was 60 km east of the radar. */
    const tops = product(TOPS, patch(10, top(40)));
    const at = (p: Level3Product, km: number) => p.table[p.data[90 * p.nGates + km]!]!;
    const now = movedTops(tops, { east: 25, north: 0 }, 300);
    expect(at(now, 67)).toBe(40);
    expect(at(now, 60)).toBeNaN();
    // The echo is where the storm is now, and the radar takes a part of it for birds.
    const scan = product(SCAN, (az, km) => (Math.hypot(km * Math.sin((az * Math.PI) / 180) - 67.5, km * Math.cos((az * Math.PI) / 180)) < 4.5 ? levelOf(45) : 0));
    const birds = product(CLASSES, () => BIRDS);
    expect(kept(scan, clean(scan, birds, tops))).toBeLessThan(0.4);
    expect(kept(scan, clean(scan, birds, now))).toBeGreaterThan(0.95);
    // Too little to matter: the same tops.
    expect(movedTops(tops, { east: 25, north: 0 }, 10)).toBe(tops);
    // And clutter stays out under them.
    expect(none(clean(scan, product(CLASSES, () => CLUTTER), now))).toBe(true);
  });
});
