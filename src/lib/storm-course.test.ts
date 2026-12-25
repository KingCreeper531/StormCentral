import { describe, expect, it } from "vitest";
import type { StormCell } from "./feeds/storm-cells";
import { cellEta } from "./feeds/cell-track";
import { destination, haversineKm } from "./geo";
import { translator } from "./i18n/core";
import "./i18n/all";
import type { WeatherAlert } from "./api/types";
import { courseUnder, courseWords, stormCourse, warnedAt } from "./storm-course";
import { CORRIDOR_KM, incomingStorms, passingStorms } from "./storm-eta";

const NORMAN = { lat: 35.22, lon: -97.44 };
const NOW = Date.parse("2026-05-20T20:00:00Z");
const MI = 1.609344;
/** A storm so many miles from Norman in that direction, 4 minutes after its scan. */
const storm = (side: number, miles: number, from: number, speedKt: number | null, minutes = 4) =>
  ({ ...destination(NORMAN, side, miles * MI), time: new Date(NOW - minutes * 60_000).toISOString(), motion: speedKt == null ? null : { fromDeg: from, speedKt } }) as StormCell;
const miles = (km: number) => `${Math.round(km / MI)} mi`;
const say = (c: StormCell, t = translator("en")) => {
  const course = stormCourse(c, NORMAN, NOW);
  return course && courseWords(course, t, miles, "2:56 PM").line;
};

/** Every rotating storm is told, however weak (lib/rotation-rule). */
const EVERY = { inside: () => true, clear: () => false };

describe("whether a storm comes to the place", () => {
  it("says it in one line", () => {
    // The one readers asked about: 57 miles northeast, moving northeast at 54 mph.
    expect(say(storm(45, 57, 225, 47))).toBe("Moving away from you");
    expect(say(storm(225, 30, 225, 35))).toBe("Coming toward you");
    expect(say(storm(20, 9, 225, 30))).toBe("Near you now, moving away");
    expect(say(storm(225, 60, 225, 30))).toBe("Moving toward you, more than an hour away");
    expect(say(storm(330, 28, 200, 6))).toBe("Moving slowly: where it goes isn't certain");
    expect(say(storm(120, 25, 0, null))).toBe("Which way it moves isn't known yet");
  });
  it("says how far off one passes, and on which side", () => {
    // Moving east, 20 miles south of the place, and 8 miles north of it.
    const south = destination(destination(NORMAN, 180, 20 * MI), 270, 25 * MI);
    expect(say({ ...storm(0, 0, 270, 40), ...south })).toBe("Passes about 20 mi south of you");
    expect(say({ ...storm(0, 0, 270, 40), ...destination(destination(NORMAN, 0, 8 * MI), 270, 25 * MI) })).toBe("Passes close by, about 8 mi north of you");
    expect(say({ ...storm(0, 0, 270, 40), ...south }, translator("es"))).toBe("Pasa a cerca de 20 mi al sur de ti");
    expect(say({ ...storm(0, 0, 270, 20), ...south })).toBe("On course to pass south of you, in more than an hour");
  });
  it("is about the storm where it is now, not where the radar saw it", () => {
    // Seen 5 miles short of the place 20 minutes ago, it has gone over it since.
    expect(say(storm(225, 5, 225, 45, 20))).toBe("Near you now, moving away");
  });
  it("gives one answer for one scan of a storm that never comes near, however the clock goes on", () => {
    // 121 miles to the southeast at its nearest, which it is two minutes after the scan.
    const c = { ...storm(0, 0, 225, 40, 0), ...destination(destination(NORMAN, 135, 121 * MI), 225, 2.5) };
    const at = (min: number) => courseWords(stormCourse(c, NORMAN, NOW + min * 60_000)!, translator("en"), miles, "").line;
    for (const min of [0, 1, 2, 3, 10, 19]) expect(at(min)).toBe("Passes about 121 mi southeast of you");
    for (let side = 0; side < 360; side += 20)
      for (const far of [15, 25, 60, 120])
        for (let from = 0; from < 360; from += 20)
          for (const kt of [4, 20, 55]) {
            const x = storm(side, far, from, kt, 0);
            const first = stormCourse(x, NORMAN, NOW)!;
            if (!("missKm" in first) || first.missKm <= 16.5) continue;
            for (const min of [1, 5, 19]) expect(stormCourse(x, NORMAN, NOW + min * 60_000)!.kind).toBe(first.kind);
          }
  });
  it("says nothing about one far away", () => {
    expect(say(storm(45, 170, 225, 47))).toBeNull();
  });
  it("never contradicts the minutes of its arrival", () => {
    let arrive = 0;
    for (let side = 0; side < 360; side += 15)
      for (const far of [1, 4, 8, 14, 16, 30, 60, 100])
        for (let from = 0; from < 360; from += 15)
          for (const kt of [0, 1, 6, 12, 30, 60]) {
            const c = storm(side, far, from, kt);
            const comes = cellEta(c, NORMAN, { now: NOW, corridorKm: CORRIDOR_KM }) != null;
            const { kind } = stormCourse(c, NORMAN, NOW)!;
            // Only a slow one right overhead is told of as here, not as coming.
            if (kind === "over" && kt < 10) continue;
            expect(kind === "toward").toBe(comes);
            arrive += Number(comes);
          }
    expect(arrive).toBeGreaterThan(500);
  });
  it("says it of every rotating storm the page says passes, however slow", () => {
    // Eight knots due north, 8 miles west of the place and 3 south: the page tells when it passes.
    const slow = { ...storm(0, 0, 180, 8, 0), ...destination(destination(NORMAN, 270, 8 * MI), 180, 3 * MI) };
    expect(say(slow)).toBe("Passes close by, about 8 mi west of you");
    let passing = 0;
    for (let side = 0; side < 360; side += 10)
      for (const far of [7, 9, 12, 16, 25, 40])
        for (let from = 0; from < 360; from += 10)
          for (const kt of [1, 3, 6, 9, 15, 40]) {
            const c = { ...storm(side, far, from, kt), id: "x", meso: 8 } as StormCell;
            const [pass] = passingStorms([c], NORMAN, NOW, EVERY);
            if (!pass) continue;
            passing++;
            const course = stormCourse(c, NORMAN, NOW)!;
            expect(course.kind).toBe("pass");
            if ("missKm" in course) expect(course.missKm).toBeCloseTo(pass.closestKm, 0);
          }
    expect(passing).toBeGreaterThan(300);
  });
  it("doesn't sound like the all-clear while the storm is over the place", () => {
    expect(say(storm(45, 1.6, 225, 30, 0))).toBe("Over you or right beside you now");
    expect(say(storm(45, 1.6, 0, null))).toBe("Over you or right beside you now");
    expect(say(storm(45, 6, 225, 30, 0))).toBe("Near you now, moving away");
  });
  it("goes with \"Arriving now\" for the minute after its time", () => {
    // Moving east, 5 miles north of the place: at its closest at 20:00.
    const at = destination(destination(NORMAN, 0, 5 * MI), 270, 1);
    for (const kt of [6, 40]) {
      const c = { ...storm(0, 0, 270, kt, 0), ...at, id: "x", meso: 8 } as StormCell;
      const [comes] = incomingStorms([c], NORMAN, NOW, EVERY);
      const after = stormCourse(c, NORMAN, comes!.arrivesAt + 50_000)!;
      expect(after.kind).toBe("closest");
    }
  });
  it("only says how far one passes when that's more than the corridor of an arrival", () => {
    for (let from = 0; from < 360; from += 5) {
      const course = stormCourse(storm(200, 25, from, 40), NORMAN, NOW)!;
      if ("missKm" in course) expect(course.missKm).toBeGreaterThan(CORRIDOR_KM);
      expect(haversineKm(storm(200, 25, from, 40), NORMAN)).toBeGreaterThan(CORRIDOR_KM);
    }
  });
});

describe("the warning that holds for the place", () => {
  const alert = (event: string, more: Partial<WeatherAlert> = {}) => ({ event, tags: [], source: "nws", ...more }) as unknown as WeatherAlert;
  const at = (event: string, distanceKm = 0, more?: Partial<WeatherAlert>) => warnedAt([{ alert: alert(event, more), distanceKm }], true);
  it("knows them by what they are, not by one name", () => {
    expect(at("Tornado Warning")).toBe("here");
    expect(at("Extreme Wind Warning")).toBe("here");
    expect(at("Severe Thunderstorm Warning", 0, { source: "eccc" })).toBe("storm");
    expect(at("Special Marine Warning")).toBe("storm");
    expect(at("Tornado Watch")).toBeNull();
    expect(at("Severe Thunderstorm Watch")).toBeNull();
    expect(at("Flood Warning")).toBeNull();
  });
  it("counts one whose edge the place is at", () => {
    expect(at("Tornado Warning", 3)).toBe("tornado");
    expect(at("Tornado Warning", 3.5)).toBeNull();
  });
  it("takes the worst, and an unread list for no all-clear", () => {
    expect(warnedAt([{ alert: alert("Severe Thunderstorm Warning"), distanceKm: 0 }, { alert: alert("Tornado Warning"), distanceKm: 2 }], true)).toBe("tornado");
    expect(warnedAt([], false)).toBe("unknown");
    expect(warnedAt([], true)).toBeNull();
  });
  it("leaves out what calms, and all of it under a tornado warning", () => {
    const calm = ["near", "away", "toward-late"] as const;
    for (const kind of calm) for (const warned of ["here", "tornado", "storm", "unknown"] as const) expect(courseUnder({ kind }, warned)).toBeNull();
    for (const kind of calm) expect(courseUnder({ kind }, null)).toEqual({ kind });
    for (const kind of ["toward", "over", "closest", "slow", "old"] as const) {
      expect(courseUnder({ kind }, "storm")).toEqual({ kind });
      expect(courseUnder({ kind }, "tornado")).toBeNull();
      expect(courseUnder({ kind }, "here")).toBeNull();
    }
  });
});
