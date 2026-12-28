import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { FlatCamera } from "@/lib/map/flat-camera";
import type { TvsDetection } from "@/lib/tvs-marks";
import { pressedRotation, pressedWarning } from "./pressed";

const el = { clientWidth: 390, clientHeight: 541, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0 }) } as unknown as HTMLElement;
const camera = new FlatCamera(el, { center: [-97.5, 35.5], zoom: 7, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
const square = (id: string, lon: number, lat: number, d: number, more: Partial<WeatherAlert> = {}) =>
  ({ id, event: "Severe Thunderstorm Warning", source: "nws", category: "convective", color: "#ffa500", tags: [], rank: 80, geometry: { type: "Polygon", coordinates: [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]] }, ...more }) as unknown as WeatherAlert;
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
});
