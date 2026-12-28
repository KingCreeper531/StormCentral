import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { FlatCamera } from "@/lib/map/flat-camera";
import type { TvsDetection } from "@/lib/tvs-marks";
import { outlineOf, type Shapes } from "@/lib/zones/format";
import { setParts } from "@/lib/zones/parts";
import { pressedRotation, pressedWarnings } from "./pressed";

const el = { clientWidth: 390, clientHeight: 541, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0 }) } as unknown as HTMLElement;
const camera = new FlatCamera(el, { center: [-97.5, 35.5], zoom: 7, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
const square = (id: string, lon: number, lat: number, d: number, more: Partial<WeatherAlert> = {}) =>
  ({ id, event: "Severe Thunderstorm Warning", source: "nws", category: "convective", color: "#ffa500", tags: [], rank: 80, geometry: { type: "Polygon", coordinates: [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]] }, ...more }) as unknown as WeatherAlert;
const pressedWarning = (...of: Parameters<typeof pressedWarnings>) => pressedWarnings(...of)[0] ?? null;
const at = (lon: number, lat: number, dx = 0) => {
  const { x, y } = camera.project([lon, lat]);
  return { x: x + dx, y };
};

describe("a press on the picture before the map", () => {
  const watch = square("watch", -97.5, 35.5, 2, { event: "Tornado Watch", area: true, rank: 90 });
  const storm = square("storm", -97.5, 35.5, 0.25);
  const tornado = square("tornado", -97.4, 35.5, 0.1, { event: "Tornado Warning", rank: 100 });
  const all = [tornado, watch, storm];

  it("means the topmost warning it lies in: a storm's over a watch, a tornado's over a storm's", () => {
    expect(pressedWarning(all, camera, at(-97.4, 35.5))).toBe("tornado");
    expect(pressedWarning(all, camera, at(-97.7, 35.5))).toBe("storm");
    expect(pressedWarning(all, camera, at(-98.2, 35.5))).toBe("watch");
    expect(pressedWarning([...all].reverse(), camera, at(-97.4, 35.5))).toBe("tornado");
    // The opened one names the others there.
    expect(pressedWarnings(all, camera, at(-97.4, 35.5))).toEqual(["tornado", "storm", "watch"]);
  });

  it("means a storm's warning beside whose line it lies, no farther than a finger is wide, and never a watch's", () => {
    expect(pressedWarning([storm], camera, at(-97.25, 35.5, 12))).toBe("storm");
    expect(pressedWarning([storm], camera, at(-97.25, 35.5, 17))).toBeNull();
    expect(pressedWarning([watch], camera, at(-95.5, 35.5, 5))).toBeNull();
    expect(pressedWarning([], camera, at(-97.5, 35.5))).toBeNull();
  });

  it("means a rotation's triangle first where one lies there", () => {
    const o = { detections: [{ id: "K1", tvs: "TVS", lat: 35.6, lon: -97.3, rangeKm: 40 } as unknown as TvsDetection], marks: [], place: { lat: 35.2, lon: -98 } };
    expect(pressedRotation(o, camera, at(-97.3, 35.6, 6))).toBe("K1");
    expect(pressedRotation(o, camera, at(-97.3, 35.6, 40))).toBeNull();
  });

  it("means the alert itself where its zones are drawn in parts, also on their border", async () => {
    await import("@/lib/zones/draw");
    const shapes: Shapes = { scale: 1, lines: [[[-98, 35], [-98, 36], [-97, 36], [-97, 35], [-98, 35]]], cells: [{ ids: [1], edge: [0] }], zones: new Map([[1, [0]]]) };
    const zoned = (id: string, event: string, rank: number) => {
      const a = square(id, -97.5, 35.5, 0.5, { event, rank, area: true, geometry: outlineOf(shapes, [0])! });
      setParts(a, { build: "x", zones: [1], rest: null }, { shapes, files: new Map([[1, "/zones/x/1.bin"]]) });
      return a;
    };
    const both = [zoned("wind", "Wind Advisory", 14), zoned("winter", "Winter Storm Warning", 50)];
    for (const spot of [at(-97.5, 35.5), at(-97.001, 35.5)]) expect(pressedWarning(both, camera, spot)).toBe("winter");
    expect(pressedWarning(both, camera, at(-96.9, 35.5))).toBeNull();
    expect(pressedWarning([...both, storm], camera, at(-97.5, 35.5))).toBe("storm");
  });
});
