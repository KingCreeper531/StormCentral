import { beforeEach, describe, expect, it } from "vitest";
import { closeStorm3d, showStorm3d, standsAlone, useStorm3d } from "@/store/storm-3d-store";
import { WARNINGS_SRC } from "../map/layers/warnings-style";
import { endsBy, inPicture, viewBack, WARNINGS, type Around } from "./storm-3d-rules";

const NORMAN = { lat: 35.2226, lon: -97.4395 };
const TULSA = { lat: 36.154, lon: -95.9928 };
const STORM = { lat: 35.335, lon: -97.52 };
const calm: Around = { place: NORMAN, red: null, archived: false };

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
  it("is the archive", () => expect(endsBy(calm, { ...calm, archived: true })).toBe("archive"));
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
    const shown = { is: "shown", time: 0, heightKm: 12, heavyKm: 9, more: true, awayKm: 22, blindKm: 0.2, newer: null } as const;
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
  expect(viewBack(before, true)).toEqual(before);
  expect(viewBack({ ...before, pitch: 0, bearing: 0 }, false)).toEqual({ ...before, pitch: 0, bearing: 0 });
  expect(viewBack({ ...before, pitch: 79 }, true).pitch).toBe(60);
});

it("knows the warnings' source by its name", () => expect(WARNINGS).toBe(WARNINGS_SRC));
