import { describe, expect, it } from "vitest";
import type { StormMotion } from "./api/types";
import { destination, haversineKm } from "./geo";
import { nearestFirst } from "./path-words";
import { BEHIND_KM, coneHalfKm, samePlaces, stormNow, stormPaths, townsInPath, type PathPlace } from "./storm-path";
import { pathTimed } from "./storm-path-rules";

const NOW = Date.parse("2026-05-20T22:00:00Z");
// Moving due east at 30 kt (55.56 km/h) from near Norman, OK, as of now.
const EAST: StormMotion = { time: new Date(NOW).toISOString(), headingDeg: 90, speedKt: 30, positions: [[-97.44, 35.22]] };
const start = { lat: 35.22, lon: -97.44 };
const ahead = (km: number, sideKm = 0, name = "Town"): PathPlace => {
  const p = destination(start, 90, km);
  const q = sideKm ? destination(p, sideKm > 0 ? 0 : 180, Math.abs(sideKm)) : p;
  return { name, size: 1, lat: q.lat, lon: q.lon };
};

describe("stormPaths", () => {
  it("runs an hour ahead with a mark every 15 minutes, at the right places and times", () => {
    const [path] = stormPaths(EAST, NOW);
    expect(path!.marks.map((m) => m.minutes)).toEqual([0, 15, 30, 45, 60]);
    expect(path!.marks[4]!.at).toBe(NOW + 3_600_000);
    // 30 kt for an hour is 55.6 km.
    expect(haversineKm(start, path!.marks[4]!)).toBeCloseTo(55.56, 1);
    expect(path!.line).toHaveLength(13);
  });

  it("widens the cone with distance and closes it", () => {
    const [path] = stormPaths(EAST, NOW);
    const ring = path!.cone;
    expect(ring[0]).toEqual(ring.at(-1));
    // Left side first (north of an eastbound storm): from 8 km behind it, 8 km wide there and at the storm, 8 + 0.2 × 55.6 at the end.
    const at = (i: number) => ({ lon: ring[i]![0], lat: ring[i]![1] });
    expect(haversineKm(at(0), destination(start, 270, BEHIND_KM))).toBeCloseTo(8, 1);
    expect(haversineKm(at(1), start)).toBeCloseTo(8, 1);
    expect(haversineKm(at(13), path!.marks[4]!)).toBeCloseTo(coneHalfKm(55.56), 0);
  });

  it("moves the storm on from the warning's time, and stops at the warning's end", () => {
    const issued = { ...EAST, time: new Date(NOW - 20 * 60_000).toISOString() };
    expect(haversineKm(stormNow(issued, NOW)[0]!, start)).toBeCloseTo(18.52, 1);
    const [short] = stormPaths(EAST, NOW, NOW + 25 * 60_000);
    expect(short!.marks.map((m) => m.minutes)).toEqual([0, 15]);
    expect(stormPaths(EAST, NOW, NOW + 2 * 60_000)).toEqual([]);
  });

  it("draws nothing for a storm that's barely moving, and one path per reference point", () => {
    expect(stormPaths({ ...EAST, speedKt: 2 }, NOW)).toEqual([]);
    expect(stormPaths({ ...EAST, positions: [[-97.44, 35.22], [-97.6, 34.9]] }, NOW)).toHaveLength(2);
  });
});

describe("samePlaces", () => {
  it("compares towns by what they are, not their order", () => {
    const a = ahead(10, 0, "A");
    const b = ahead(20, 0, "B");
    expect(samePlaces([a, b], [{ ...b }, { ...a }])).toBe(true);
    expect(samePlaces([a, b], [a])).toBe(false);
    expect(samePlaces([a], [b])).toBe(false);
  });
});

describe("townsInPath", () => {
  it("finds towns ahead of the middle of a line of storms", () => {
    const south = destination(start, 180, 60);
    const line = { ...EAST, positions: [[start.lon, start.lat], [south.lon, south.lat]] as [number, number][] };
    const middle = destination(destination(start, 180, 30), 90, 20);
    expect(townsInPath(line, [{ name: "Middle", size: 1, ...middle }], NOW).map((t) => t.name)).toEqual(["Middle"]);
  });

  it("finds the towns inside the cone, soonest first, with arrival times", () => {
    const towns = townsInPath(EAST, [ahead(40, 0, "Later"), ahead(20, 2, "Sooner"), ahead(30, 15, "Off to the side"), ahead(-10, 0, "Left behind"), ahead(80, 0, "Too far")], NOW);
    expect(towns.map((t) => t.name)).toEqual(["Sooner", "Later"]);
    // 20 km at 55.56 km/h: 21.6 minutes.
    expect(towns[0]!.minutes).toBeCloseTo(21.6, 0);
    expect(towns[0]!.at).toBeCloseTo(NOW + towns[0]!.minutes * 60_000, -2);
  });

  it("allows more room to the side the farther out a town is", () => {
    // 12 km off the line: outside the cone 5 km out (9 km wide), inside 40 km out (16 km wide).
    expect(townsInPath(EAST, [ahead(5, 12)], NOW)).toEqual([]);
    expect(townsInPath(EAST, [ahead(40, 12)], NOW)).toHaveLength(1);
  });

  it("has the towns beside the storm and right behind it as there now, and no others", () => {
    const towns = townsInPath(EAST, [ahead(-6, 0, "Behind"), ahead(1, 7, "Beside"), ahead(-6, 7, "Behind and beside"), ahead(5, 0, "Next"), ahead(12, 0, "Ahead"), ahead(3, 11, "Off")], NOW);
    expect(towns.filter((t) => t.here).map((t) => t.name).sort()).toEqual(["Behind", "Behind and beside", "Beside", "Next"]);
    expect(towns.filter((t) => !t.here).map((t) => t.name)).toEqual(["Ahead"]);
    expect(towns.find((t) => t.name === "Behind")!.minutes).toBe(0);
  });

  it("has a town as there now when one end of a line of storms is over it, though another end is still coming", () => {
    const back = destination(start, 270, 20);
    const line = { ...EAST, positions: [[start.lon, start.lat], [back.lon, back.lat]] as [number, number][] };
    expect(townsInPath(line, [ahead(-7)], NOW).map((t) => [t.here, Math.round(t.minutes)])).toEqual([[true, 0]]);
  });

  it("names a town once that two map tiles have at slightly different spots, and two of the same name apart", () => {
    const at = (lat: number) => ({ ...ahead(30), lat });
    const { lat } = ahead(30);
    // Either side of where the second decimal is rounded.
    const edge = Math.round(lat * 100) / 100 + 0.005;
    expect(townsInPath(EAST, [at(edge - 0.00002), at(edge + 0.00002)], NOW)).toHaveLength(1);
    expect(townsInPath(EAST, [at(lat), { ...ahead(40), name: ahead(30).name }], NOW)).toHaveLength(2);
  });

  it("puts the towns the storm is at first where not all can be named, then those within ten minutes, then the biggest and the soonest", () => {
    const town = (name: string, size: number, minutes: number, here = false) => ({ name, size, minutes, here, at: NOW + minutes * 60_000, lat: 0, lon: 0 });
    const towns = [town("City", 0, 40), town("Late town", 1, 30), town("Early town", 1, 20), town("Far village", 2, 11), town("Near village", 2, 10), town("Near town", 1, 10), town("Hamlet", 2, 0, true)];
    expect(nearestFirst(towns).map((t) => t.name)).toEqual(["Hamlet", "Near town", "Near village", "City", "Early town", "Late town", "Far village"]);
  });

  it("gives clock times only from a motion line of the last quarter of an hour", () => {
    expect(pathTimed(EAST, NOW + 15 * 60_000)).toBe(true);
    expect(pathTimed(EAST, NOW + 16 * 60_000)).toBe(false);
    expect(pathTimed({ time: "" }, NOW)).toBe(false);
  });

  it("stops at the warning's end and counts a town on two tracks once", () => {
    expect(townsInPath(EAST, [ahead(40)], NOW, NOW + 30 * 60_000)).toEqual([]);
    const two: StormMotion = { ...EAST, positions: [[-97.44, 35.22], [-97.44, 35.225]] };
    expect(townsInPath(two, [ahead(20)], NOW)).toHaveLength(1);
  });

  it("puts the bigger place first when two are reached at the same minute", () => {
    const p = ahead(20);
    const towns = townsInPath(EAST, [{ ...p, name: "Village", size: 2 }, { ...p, name: "City", size: 0 }], NOW);
    expect(towns.map((t) => t.name)).toEqual(["City", "Village"]);
  });
});
