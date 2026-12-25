import { describe, expect, it } from "vitest";
import { askForPlace, isTheirsAfterAll, linkedPlace, wasWatched } from "./first-visit";
import { mayNeedPlace } from "./may-need-place";
import { roomForQuestion, watchesNowhere } from "./first-visit-room";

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

describe("the question for a place, before the settings are read", () => {
  const app = (source: string) => JSON.stringify({ state: { location: { source } }, version: 1 });
  const alerts = (enabled: boolean) => JSON.stringify({ state: { places: [], settings: { enabled } }, version: 1 });
  it("is expected with notifications on and no place but the example", () => {
    expect(mayNeedPlace(app("default"), alerts(true))).toBe(true);
    expect(mayNeedPlace(null, alerts(true))).toBe(true);
    expect(mayNeedPlace(app("default"), alerts(false))).toBe(false);
    expect(mayNeedPlace(app("search"), alerts(true))).toBe(false);
    expect(mayNeedPlace(app("default"), null)).toBe(false);
    expect(mayNeedPlace("{", "{")).toBe(false);
  });
});

describe("the starting place of somebody who does live there", () => {
  const start = { ...NORMAN, source: "default" } as const;
  const off = { enabled: false, watchCurrent: true };
  const on = { enabled: true, watchCurrent: true };
  const near = [{ lat: 35.22, lon: -97.44 }];
  const elsewhere = [{ lat: 36.15, lon: -95.99 }];
  it("is theirs when they saved it", () => {
    expect(isTheirsAfterAll(start, { places: near })).toBe(true);
  });
  it("stays an example for everybody else, with notifications on too", () => {
    for (const places of [[], elsewhere]) expect(isTheirsAfterAll(start, { places })).toBe(false);
    expect(isTheirsAfterAll({ ...start, source: "url" }, { places: near })).toBe(false);
  });
  it("had its warnings sent when notifications were on for it, or a custom alert was", () => {
    const rule = { placeId: "current", enabled: true };
    const saved = { enabled: true, watchCurrent: false };
    expect(wasWatched(start, { settings: on, rules: [] })).toBe(true);
    expect(wasWatched(start, { settings: saved, rules: [rule] })).toBe(true);
    expect(wasWatched(start, { settings: saved, rules: [{ ...rule, enabled: false }, { ...rule, placeId: "a" }] })).toBe(false);
    expect(wasWatched(start, { settings: off, rules: [rule] })).toBe(false);
    expect(wasWatched({ source: "search" }, { settings: on, rules: [] })).toBe(false);
  });
  it("is nowhere to send warnings for until a place is chosen or saved, but for whom they go on", () => {
    expect(watchesNowhere(start, { places: [], settings: on }, false)).toBe(true);
    expect(watchesNowhere(start, { places: [], settings: on }, true)).toBe(false);
    expect(watchesNowhere(start, { places: elsewhere, settings: on }, false)).toBe(false);
    expect(watchesNowhere(start, { places: [], settings: { enabled: true, watchCurrent: false } }, false)).toBe(false);
    expect(watchesNowhere({ source: "search" }, { places: [], settings: on }, false)).toBe(false);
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
