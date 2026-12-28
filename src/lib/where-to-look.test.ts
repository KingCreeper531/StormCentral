import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "./api/types";
import type { StormCell } from "./feeds/storm-cells";
import { destination } from "./geo";
import { translator } from "./i18n/core";
import "./i18n/all";
import { degreesUp, whereToLook } from "./where-to-look";

const place = { lat: 40.229, lon: -100.838, name: "Culbertson, NE" };
/** 5:40 in the afternoon. */
const NOW = Date.parse("2019-05-17T22:40:00Z");
const MI = 1.609344;
const storm = (miles: number, more: Partial<StormCell> = {}) =>
  ({ id: "GLD-N1", ...destination(place, 225, miles * MI), time: new Date(NOW - 6 * 60_000).toISOString(), topKft: 45, maxDbz: 60, tvs: null, meso: null, maxHailIn: null, severeHailProb: null, motion: null, ...more }) as StormCell;
const warning = (event: string, distanceKm = 0) => ({ alert: { event, tags: [], severity: "Severe", source: "nws" } as unknown as WeatherAlert, distanceKm });
const say = (c: StormCell, more: Partial<Parameters<typeof whereToLook>[1]> = {}, lang: "en" | "es" = "en") => whereToLook(c, { cells: [c], near: [], known: true, place, now: NOW, ...more }, translator(lang));

describe("where to look for a storm", () => {
  it("counts the height with the Earth's curve", () => {
    expect(degreesUp(13.716, 30 * MI)).toBeCloseTo(15.7, 1);
    expect(degreesUp(13.716, 60 * MI)).toBeCloseTo(7.7, 1);
  });

  it("says it in fists, in both languages", () => {
    expect(say(storm(15))).toBe("From a window in Culbertson, look southwest. Its top is about 3 fists above the horizon, or higher (your fist at arm's length). Clouds, trees or rain may hide it.");
    expect(say(storm(45))).toContain("about one fist above");
    expect(say(storm(55, { topKft: 20 }))).toContain("low above the horizon");
    expect(say(storm(15), { place: { ...place, name: "My location" } })).toMatch(/^From a window at your place, look southwest\./);
    expect(say(storm(15), {}, "es")).toBe("Desde una ventana en Culbertson, mira hacia el suroeste. Su parte más alta está a unos 3 puños sobre el horizonte, o más arriba (tu puño con el brazo estirado). Las nubes, los árboles o la lluvia pueden taparla.");
  });

  it("looks where the storm is now, not where the scan saw it", () => {
    // Due west 20 miles at the scan, going north at 60 knots for 15 minutes.
    const c = storm(0, { ...destination(place, 270, 20 * MI), time: new Date(NOW - 15 * 60_000).toISOString(), motion: { fromDeg: 180, speedKt: 60 } });
    expect(say(c)).toContain("look northwest");
  });

  it("says nothing with any storm within 10 miles, or there within 10 minutes", () => {
    expect(say(storm(9))).toBeNull();
    expect(say(storm(30), { cells: [storm(30), storm(8, { id: "GLD-B2" })] })).toBeNull();
    expect(say(storm(14, { motion: { fromDeg: 225, speedKt: 35 } }))).toBeNull();
    // Near at its scan, and gone by its motion.
    expect(say(storm(9, { motion: { fromDeg: 45, speedKt: 60 } }))).toBeNull();
    expect(say(storm(30), { cells: [storm(8, { maxDbz: 25 })] })).not.toBeNull();
  });

  it("says nothing for a storm the radar sees spinning", () => {
    expect(say(storm(20, { tvs: "TVS" }))).toBeNull();
    expect(say(storm(20, { tvs: "ETVS" }))).toBeNull();
    expect(say(storm(20, { meso: 6 }))).toBeNull();
    // Too far from its radar to tell.
    expect(say(storm(20, { rangeKm: 260 }))).toBeNull();
    expect(say(storm(20, { rangeKm: 200 }))).not.toBeNull();
  });

  it("says nothing under a warning to act on, beside one, or while they aren't known", () => {
    for (const event of ["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Extreme Wind Warning"]) {
      expect(say(storm(20), { near: [warning(event)] }), event).toBeNull();
      expect(say(storm(20), { near: [warning(event, 2)] }), event).toBeNull();
    }
    expect(say(storm(20), { near: [warning("Tornado Watch"), warning("Tornado Warning", 40)] })).not.toBeNull();
    expect(say(storm(20), { known: false })).toBeNull();
  });

  it("says nothing at night, for one too far away, without a top or from an old scan", () => {
    const night = Date.parse("2019-05-18T04:00:00Z");
    expect(say(storm(20, { time: new Date(night - 300_000).toISOString() }), { now: night })).toBeNull();
    expect(say(storm(62))).toBeNull();
    expect(say(storm(20, { topKft: null }))).toBeNull();
    expect(say(storm(20, { time: new Date(NOW - 25 * 60_000).toISOString() }))).toBeNull();
  });
});
