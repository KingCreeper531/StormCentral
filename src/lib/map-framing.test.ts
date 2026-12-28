import { describe, expect, it } from "vitest";
import { mercatorY, type LatLon, type PolygonalGeometry } from "./geo";
import { isSameWarning, warningFrame, WIDE_ZOOM, type FrameInput, type MapFrame } from "./map-framing";
import type { StormMark } from "./map-marks";

const NOW = Date.UTC(2023, 3, 20, 0, 35);
const NORMAN = { lat: 35.2226, lon: -97.4395 };
const RING = [[-97.72, 34.98], [-97.8, 35.16], [-97.67, 35.24], [-97.32, 35.37], [-97.19, 35.08], [-97.72, 34.98]];
const AREA: PolygonalGeometry = { type: "Polygon", coordinates: [RING] };
const core: StormMark = { id: "core", kind: "hail", scan: { lat: 35.205, lon: -97.626 }, now: { lat: 35.218, lon: -97.562 }, headingDeg: 76, speedKt: 26, at: NOW + 13 * 60_000, time: "7:48 PM", lines: [], short: "" };
const rot: StormMark = { ...core, id: "rot", scan: { lat: 35.075, lon: -97.648 }, now: { lat: 35.088, lon: -97.584 }, at: NOW + 20 * 60_000 };

/** Where a point lands on the map in that view. */
function onScreen(f: MapFrame, i: FrameInput, p: LatLon) {
  const world = 512 * 2 ** f.zoom;
  const pad = { top: 0, right: 0, bottom: 0, left: 0, ...i.padding };
  return {
    x: pad.left + (i.width - pad.left - pad.right) / 2 + ((p.lon - f.center.lon) / 360) * world,
    y: pad.top + (i.height - pad.top - pad.bottom) / 2 - ((mercatorY(p.lat) - mercatorY(f.center.lat)) / (2 * Math.PI)) * world,
  };
}
const frameOf = (o: Partial<FrameInput>) => {
  const input: FrameInput = { area: AREA, place: NORMAN, marks: [core, rot], now: NOW, width: 984, height: 492, ...o };
  return { input, frame: warningFrame(input) };
};

describe("warningFrame", () => {
  it.each([
    ["Daily, desktop", { width: 984, height: 492 }],
    ["Radar, desktop, under the column", { width: 1356, height: 792, padding: { left: 372, bottom: 108 } }],
    ["Daily, phone", { width: 390, height: 206 }],
    ["Radar, phone", { width: 390, height: 354, padding: { bottom: 44 } }],
    ["a landscape phone", { width: 700, height: 300 }],
    ["2560 px", { width: 2100, height: 1000 }],
    ["Radar, a phone held sideways, 740 x 360, between the warning and the sheet", { width: 740, height: 210, padding: { top: 103, bottom: 45, left: 8, right: 8 }, edge: 5 }],
  ] as [string, Partial<FrameInput> & { edge?: number }][])("shows the whole warning and the place in the free part of the map: %s", (_, { edge = 10, ...size }) => {
    const { input, frame } = frameOf(size);
    expect(frame).not.toBeNull();
    const pad = { top: 0, right: 0, bottom: 0, left: 0, ...input.padding };
    for (const p of [...RING.map(([lon, lat]) => ({ lat: lat!, lon: lon! })), NORMAN, core.scan!, rot.scan!]) {
      const { x, y } = onScreen(frame!, input, p);
      expect(x).toBeGreaterThanOrEqual(pad.left + 10);
      expect(x).toBeLessThanOrEqual(input.width - pad.right - 10);
      expect(y).toBeGreaterThanOrEqual(pad.top + edge);
      expect(y).toBeLessThanOrEqual(input.height - pad.bottom - edge);
    }
  });

  it("leaves room for the labels on the side the storms come from", () => {
    const { input, frame } = frameOf({ width: 390, height: 354 });
    const left = Math.min(...RING.map(([lon, lat]) => onScreen(frame!, input, { lat: lat!, lon: lon! }).x));
    expect(left).toBeGreaterThan(115);
    // From the east, the room is on the right.
    const back = (m: StormMark): StormMark => ({ ...m, scan: { lat: 35.2, lon: -97.22 }, now: { lat: 35.2, lon: -97.25 }, headingDeg: 270 });
    const east = frameOf({ width: 390, height: 354, marks: [back(core)] });
    const right = Math.max(...RING.map(([lon, lat]) => onScreen(east.frame!, east.input, { lat: lat!, lon: lon! }).x));
    expect(390 - right).toBeGreaterThan(115);
  });

  it("shows the weather around the warning on a large map, and all of the warning it can on a small one", () => {
    // The zooms the design was drawn at: 8.3 and 8.4 on a desktop, 8 on a phone.
    const zoom = (width: number, height: number) => frameOf({ width, height }).frame!.zoom;
    expect(Math.abs(zoom(984, 492) - 8.3)).toBeLessThan(0.35);
    expect(Math.abs(zoom(984, 792) - 8.4)).toBeLessThan(0.35);
    expect(Math.abs(zoom(390, 206) - 8)).toBeLessThan(0.35);
    expect(Math.abs(zoom(390, 354) - 8)).toBeLessThan(0.35);
  });

  it("returns bounds that are the free part of the map", () => {
    const { input, frame } = frameOf({ width: 1356, height: 792, padding: { left: 372, bottom: 108 } });
    const nw = onScreen(frame!, input, { lat: frame!.bounds.north, lon: frame!.bounds.west });
    const se = onScreen(frame!, input, { lat: frame!.bounds.south, lon: frame!.bounds.east });
    expect(nw.x).toBeCloseTo(372, 3);
    expect(nw.y).toBeCloseTo(0, 3);
    expect(se.x).toBeCloseTo(1356, 3);
    expect(se.y).toBeCloseTo(792 - 108, 3);
  });

  it("is only for a warning that covers the place", () => {
    expect(frameOf({ place: { lat: 36.15, lon: -95.99 } }).frame).toBeNull();
    expect(frameOf({ area: null }).frame).toBeNull();
    expect(frameOf({ height: 60 }).frame).toBeNull();
  });

  it("doesn't zoom in on a tiny warning, or out past the opening view for a huge one", () => {
    const box = (d: number): PolygonalGeometry => ({ type: "Polygon", coordinates: [[[-97.44 - d, 35.22 - d], [-97.44 + d, 35.22 - d], [-97.44 + d, 35.22 + d], [-97.44 - d, 35.22 + d], [-97.44 - d, 35.22 - d]]] });
    expect(frameOf({ area: box(0.01), marks: [] }).frame!.zoom).toBe(9.5);
    const big = frameOf({ area: box(9), marks: [] }).frame!;
    expect(big.zoom).toBe(WIDE_ZOOM);
    expect(big.center.lat).toBeCloseTo(NORMAN.lat, 5);
    expect(big.center.lon).toBeCloseTo(NORMAN.lon, 5);
  });

  it("frames the part of a many-part area the place is in", () => {
    const far = RING.map(([lon, lat]) => [lon! + 5, lat! + 3]);
    const { frame } = frameOf({ area: { type: "MultiPolygon", coordinates: [[far], [RING]] } });
    expect(frame!.zoom).toBeCloseTo(frameOf({}).frame!.zoom, 5);
  });
});

describe("isSameWarning", () => {
  it("knows an update of a warning it has seen", () => {
    const seen = new Set(["a"]);
    expect(isSameWarning({ id: "a" }, seen)).toBe(true);
    expect(isSameWarning({ id: "b", references: ["a"] }, seen)).toBe(true);
    expect(isSameWarning({ id: "c", references: ["x"] }, seen)).toBe(false);
  });
});
