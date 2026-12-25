import { describe, expect, it } from "vitest";
import { askForPlace, isTheirsAfterAll, linkedPlace, roomForQuestion } from "./first-visit";

const NORMAN = { lat: 35.2226, lon: -97.4395 };

describe("asking a newcomer where they live", () => {
  it("asks while the place is one nobody chose, until it's answered or closed", () => {
    expect(askForPlace({ location: { source: "default" }, asked: false, linked: false })).toBe(true);
    expect(askForPlace({ location: { source: "default" }, asked: true, linked: false })).toBe(false);
  });

  it("never asks someone who searched for a place or uses their location", () => {
    for (const source of ["search", "gps"] as const) expect(askForPlace({ location: { source }, asked: false, linked: false })).toBe(false);
  });

  it("leaves a link to a place alone, and asks on the next visit without one", () => {
    expect(askForPlace({ location: { source: "url" }, asked: false, linked: true })).toBe(false);
    expect(askForPlace({ location: { source: "url" }, asked: false, linked: false })).toBe(true);
  });
});

describe("the starting place of somebody who does live there", () => {
  const start = { ...NORMAN, source: "default" } as const;
  const off = { enabled: false, watchCurrent: true };
  const on = { enabled: true, watchCurrent: true };
  it("is theirs when they saved it or have its warnings sent", () => {
    for (const asked of [true, false]) expect(isTheirsAfterAll(start, { places: [{ lat: 35.22, lon: -97.44 }], settings: off }, asked)).toBe(true);
    expect(isTheirsAfterAll(start, { places: [], settings: on }, true)).toBe(true);
  });
  it("stays an example for everybody else, and with notifications on until the question is answered or closed", () => {
    expect(isTheirsAfterAll(start, { places: [], settings: off }, true)).toBe(false);
    expect(isTheirsAfterAll(start, { places: [{ lat: 36.15, lon: -95.99 }], settings: { enabled: true, watchCurrent: false } }, true)).toBe(false);
    expect(isTheirsAfterAll({ ...start, source: "url" }, { places: [NORMAN], settings: off }, true)).toBe(false);
    expect(isTheirsAfterAll(start, { places: [], settings: on }, false)).toBe(false);
  });
});

describe("a link to a place", () => {
  it("is an address with a place in it", () => {
    expect(linkedPlace("?mode=severe&lat=36.1540&lon=-95.9928&name=Tulsa", NORMAN, false)).toBe(true);
    for (const none of ["", "?mode=severe", "?lat=&lon=", "?lat=36", "?lat=95&lon=0"]) expect(linkedPlace(none, NORMAN, false)).toBe(false);
  });

  it("counts for the starting place too, but not when the app wrote that into the address itself", () => {
    expect(linkedPlace("?lat=35.2226&lon=-97.4395", NORMAN, false)).toBe(true);
    expect(linkedPlace("?mode=severe&lat=35.2226&lon=-97.4395", NORMAN, true)).toBe(false);
  });
});

describe("the question and the warning lines", () => {
  const line = (top: number, bottom: number, scrolled = 0) => ({ top, bottom, left: 12, right: 348, scrolled, fixed: false });
  const room = (lines: Parameters<typeof roomForQuestion>[0]["lines"]) => roomForQuestion({ whole: { left: 12, right: 348, height: 190 }, bar: { left: 150, right: 348, height: 60 }, foot: 564, lines });

  it("is whole when they're all above it, however far the page is scrolled", () => {
    expect(room([line(300, 360)])).toEqual({ as: "whole", shown: true, bottom: 564 });
    expect(room([line(-100, -40, 400)])).toMatchObject({ as: "whole" });
  });

  it("is a low bar when it would lie over one, or one would come under it on the way down", () => {
    expect(room([line(340, 400)])).toMatchObject({ as: "bar", shown: true });
    expect(room([line(800, 900)])).toMatchObject({ as: "bar", shown: true });
  });

  it("isn't there while a line is behind the bar", () => {
    expect(room([line(480, 540)])).toMatchObject({ as: "bar", shown: false });
    expect(room([line(480, 1200)])).toMatchObject({ as: "bar", shown: false });
    expect(room([line(380, 440, 100)])).toMatchObject({ as: "bar", shown: true });
  });

  it("goes beside a line in another column", () => {
    expect(room([{ ...line(480, 540), right: 140 }])).toMatchObject({ as: "bar", shown: true });
    expect(room([{ ...line(480, 540), left: 400, right: 700 }])).toMatchObject({ as: "whole", shown: true });
  });

  it("stands on a sheet that has the line", () => {
    expect(room([{ ...line(484, 564), fixed: true }])).toEqual({ as: "whole", shown: true, bottom: 472 });
    expect(room([line(60, 300), { ...line(484, 564), fixed: true }])).toMatchObject({ as: "bar", shown: true, bottom: 472 });
  });
});
