import { beforeEach, describe, expect, it } from "vitest";
import { closeStorm3d, showStorm3d, standsAlone, useStorm3d } from "@/store/storm-3d-store";
import { ARCHIVE_EVENTS } from "@/lib/radar/archive-events";
import { WARNINGS_SRC } from "../map/layers/warnings-style";
import { destination, haversineKm } from "@/lib/geo";
import { MAX_PITCH } from "@/lib/map/style";
import { AGE_MS, antennaOf, endsBy, inPicture, lineTimes, lowGround, movedSince, nearestScan, newestOf, paleBeside, sameTime, placeAt, shareSeen, tooNear, viewBack, WARNINGS, wider, type Around } from "./storm-3d-rules";

const NORMAN = { lat: 35.2226, lon: -97.4395 };
const TULSA = { lat: 36.154, lon: -95.9928 };
const STORM = { lat: 35.335, lon: -97.52 };
const calm: Around = { place: NORMAN, red: null, archiveAt: null };

describe("what ends a storm in 3D", () => {
  it("is a red warning that comes, not the one it was opened under", () => {
    expect(endsBy(calm, calm)).toBeNull();
    expect(endsBy(calm, { ...calm, red: "tornado-1" })).toBe("warning");
    const under = { ...calm, red: "tornado-1" };
    expect(endsBy(under, under)).toBeNull();
    expect(endsBy(under, calm)).toBeNull();
    expect(endsBy(under, { ...calm, red: "tornado-2" })).toBe("warning");
  });
  it("is another place, not a better fix of the same", () => {
    expect(endsBy(calm, { ...calm, place: { lat: 35.23, lon: -97.45 } })).toBeNull();
    expect(endsBy(calm, { ...calm, place: TULSA })).toBe("place");
  });
  it("is the archive", () => expect(endsBy(calm, { ...calm, archiveAt: 1_000 })).toBe("archive"));
});

describe("the flat radar", () => {
  const map = (at: { x: number; y: number }, center = STORM, zoom = 10) => ({ project: () => at, getContainer: () => ({ clientWidth: 400, clientHeight: 600 }), getCenter: () => ({ lat: center.lat, lng: center.lon }), getZoom: () => zoom });
  beforeEach(closeStorm3d);
  it("is back as soon as the storm is out of the picture", () => {
    expect(inPicture(map({ x: 200, y: 300 }), STORM)).toBe(true);
    for (const at of [{ x: -1, y: 300 }, { x: 401, y: 300 }, { x: 200, y: -1 }, { x: 200, y: 601 }]) expect(inPicture(map(at), STORM)).toBe(false);
    // Tilted, a storm far off is still on the map, at the horizon; and seen from high up it's a dot.
    expect(inPicture(map({ x: 200, y: 20 }, TULSA), STORM)).toBe(false);
    expect(inPicture(map({ x: 200, y: 300 }, STORM, 6), STORM)).toBe(false);
  });
  it("is only put away for a storm that's drawn and in the picture", () => {
    const shown = { is: "shown", time: 0, height: { km: 12, more: true }, heavy: null, own: true, overSea: false, at: STORM, movedKm: null, awayKm: 22, blindKm: 0.2, newer: null } as const;
    const alone = () => standsAlone(useStorm3d.getState());
    expect(alone()).toBe(false);
    showStorm3d({ id: "a", ...STORM, icao: "KTLX" });
    useStorm3d.setState({ inView: true });
    for (const is of ["looking", "failed", "none"] as const) {
      useStorm3d.setState({ state: { is } });
      expect(alone()).toBe(false);
    }
    useStorm3d.setState({ state: shown });
    expect(alone()).toBe(true);
    useStorm3d.setState({ inView: false });
    expect(alone()).toBe(false);
    useStorm3d.setState({ inView: true });
    closeStorm3d();
    expect(alone()).toBe(false);
  });
});

it("closing gives the view from before, flat where the map is flat again", () => {
  const before = { center: [-97.72, 35.34], zoom: 7.93, pitch: 40, bearing: 20, padding: { top: 0 } };
  expect(viewBack(before, MAX_PITCH)).toEqual(before);
  expect(viewBack({ ...before, pitch: 0, bearing: 0 }, 0)).toEqual({ ...before, pitch: 0, bearing: 0 });
  expect(viewBack({ ...before, pitch: 79 }, MAX_PITCH).pitch).toBe(MAX_PITCH);
});

it("knows the warnings' source by its name", () => expect(WARNINGS).toBe(WARNINGS_SRC));

describe("somebody who comes too near", () => {
  const far = { eyeM: 80_000, reachM: 20_000, zoom: 9.5, whole: 9.5, seen: 1 };
  it("sees only a colored sky from downtown or under it, and is told so", () => {
    expect(tooNear(far, null)).toBeNull();
    expect(tooNear({ ...far, eyeM: 42_000, zoom: 14.7, seen: 0.3 }, null)).toBe("close");
    expect(tooNear({ ...far, eyeM: 5_000, zoom: 14.7, seen: 0 }, null)).toBe("under");
  });
  it("isn't told when the map is only moved aside, or a little closer with most of it in the picture", () => {
    expect(tooNear({ ...far, seen: 0.2 }, null)).toBeNull();
    expect(tooNear({ ...far, zoom: 10.6, seen: 0.8 }, null)).toBeNull();
  });
  it("gets it back a little further out than it went, so that it doesn't flicker", () => {
    const edge = { ...far, zoom: 10.5, seen: 0.65 };
    expect(tooNear(edge, null)).toBeNull();
    expect(tooNear(edge, "close")).toBe("close");
    expect(tooNear({ ...edge, seen: 0.8 }, "close")).toBeNull();
  });
  it("counts how much of it is on the map, and nothing with a part behind the eye", () => {
    const map = { width: 400, height: 600 };
    expect(shareSeen([{ x: 100, y: 100 }, { x: 300, y: 300 }], map)).toBe(1);
    expect(shareSeen([{ x: 200, y: -300 }, { x: 600, y: 300 }], map)).toBe(0.25);
    expect(shareSeen([{ x: 500, y: 0 }, { x: 700, y: 100 }], map)).toBe(0);
    expect(shareSeen([{ x: 100, y: 100 }, null], map)).toBe(0);
  });
  it("has the flat radar back meanwhile: the storm no longer stands in for it", () => {
    const shown = { state: { is: "shown" } as never, inView: true };
    expect(standsAlone({ ...shown, near: null })).toBe(true);
    expect(standsAlone({ ...shown, near: "close" })).toBe(false);
  });
});

describe("an old storm", () => {
  const then: Around = { ...calm, archiveAt: Date.parse("2013-05-31T23:20Z") };
  it("stays in its moment, and ends with another one or with now", () => {
    expect(endsBy(then, then)).toBeNull();
    expect(endsBy(then, { ...then, archiveAt: then.archiveAt! + 3_600_000 })).toBe("archive");
    expect(endsBy(then, { ...then, archiveAt: null })).toBe("archive");
  });
  it("gives way to a red warning of now", () => expect(endsBy(then, { ...then, red: "tornado-1" })).toBe("warning"));
  it("is the scan whose middle is nearest to the time bar", () => {
    const at = (t: string) => ({ time: Date.parse(`2013-05-31T23:${t}Z`) });
    const scans = [at("10:12"), at("14:46"), at("19:11"), at("23:40")];
    expect(nearestScan(scans, at("20:00").time)).toBe(scans[2]);
    expect(nearestScan(scans, at("15:30").time)).toBe(scans[1]);
    expect(nearestScan([], 0)).toBeNull();
  });
  it("has no flat picture of another time under it", () => {
    expect(sameTime(0, 6 * 60_000)).toBe(true);
    expect(sameTime(0, 15 * 60_000)).toBe(false);
  });
});

it("knows where every radar of the archive stands: files from before 2008 don't say", () => {
  for (const e of ARCHIVE_EVENTS) expect(antennaOf(e.site), e.id).toMatchObject({ lat: expect.any(Number), lon: expect.any(Number), heightM: expect.any(Number) });
  expect(antennaOf("nowhere")).toBeUndefined();
});

describe("a storm that moves", () => {
  const T = Date.parse("2026-05-01T22:00:00Z");
  const MIN = 60_000;
  // 40 knots from the west: 74 km an hour.
  const cell = { id: "TLX-A1", ...STORM, icao: "KTLX", time: T, motion: { fromDeg: 270, speedKt: 40 } };
  const listed = (o: object) => ({ id: "TLX-A1", ...STORM, time: new Date(T + 20 * MIN).toISOString(), motion: cell.motion, ...o });

  it("is where it was at the scan's time, before and after the list's", () => {
    expect(haversineKm(placeAt(cell, T), STORM)).toBeLessThan(0.01);
    const later = placeAt(cell, T + 20 * MIN);
    expect(haversineKm(later, STORM)).toBeCloseTo(24.7, 1);
    expect(later.lon).toBeGreaterThan(STORM.lon);
    expect(placeAt(cell, T - 10 * MIN).lon).toBeLessThan(STORM.lon);
    expect(placeAt({ ...cell, motion: null }, T + 20 * MIN)).toEqual(STORM);
  });
  it("is told from its new place once a newer scan is asked for", () => {
    const moved = destination(STORM, 80, 25);
    const now = newestOf(cell, [listed(moved)]);
    expect(haversineKm(now, STORM)).toBeCloseTo(25, 1);
    expect(haversineKm(placeAt(now, T + 20 * MIN), moved)).toBeLessThan(0.01);
    // Gone from the list it goes on as it did, and an id given to another storm far off isn't it.
    expect(newestOf(cell, [])).toBe(cell);
    expect(newestOf(cell, [listed(destination(STORM, 200, 150))])).toBe(cell);
    // Nor is an older one newer, and a storm of the archive isn't looked for among today's.
    expect(newestOf(cell, [listed({ time: new Date(T - MIN).toISOString() })])).toBe(cell);
    const replay = { ...cell, replay: { name: "a", at: T } };
    expect(newestOf(replay, [listed(moved)])).toBe(replay);
  });
  it("says from ten minutes on how far it has likely gone", () => {
    expect(movedSince(cell, T, T + AGE_MS.word - 1)).toBeNull();
    expect(movedSince(cell, T, T + 15 * MIN)).toBe(19);
    expect(movedSince({ ...cell, motion: null }, T, T + 15 * MIN)).toBeNaN();
    expect(movedSince({ ...cell, replay: { name: "a", at: T } }, T, T + 15 * MIN)).toBeNull();
  });
});

it("takes the low ground under a storm, not the one peak in it", () => {
  const color = (m: number) => [Math.floor((m + 32768) / 256), (m + 32768) % 256, 0, 255];
  const picture = (m: number[]) => Uint8ClampedArray.from(m.flatMap(color));
  expect(lowGround(picture([3374, 1402, 1400, 1500, 2100, 1410, 3000, 1390]))).toBeCloseTo(1.402, 2);
  expect(lowGround(picture([-20, -20, -20, 5]))).toBe(0);
  expect(() => lowGround(new Uint8ClampedArray(16))).toThrow();
});

it("draws a warning's outline as wide in the low view as from above", () => {
  expect([0, 40, 60, 76, 82].map(lineTimes)).toEqual([1, 1.5, 2, 2.5, 2.5]);
  expect(wider(3, 2)).toBe(6);
  expect(wider(["interpolate", ["linear"], ["zoom"], 4, 1.5, 8, ["case", ["get", "a"], 3, 2]], 2)).toEqual(["interpolate", ["linear"], ["zoom"], 4, 3, 8, ["*", 2, ["case", ["get", "a"], 3, 2]]]);
  expect(wider(["step", ["zoom"], 1, 6, 2], 2)).toEqual(["step", ["zoom"], 2, 6, 4]);
});

it("lays the flat radar under it pale, and not at all from another time", () => {
  expect(paleBeside(0, 9 * 60_000)).toBeGreaterThan(0);
  expect(paleBeside(0, 11 * 60_000)).toBe(0);
  expect(paleBeside(0, undefined)).toBe(0);
});
