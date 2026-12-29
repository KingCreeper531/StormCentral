import type { Map as MlMap } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { groundBox, groundTop, trueBounds } from "./ground-in-view";
import { MAX_PITCH } from "./style";

const view = (pitch: number, top = 0, bottom = 0) => ({ getContainer: () => ({ clientWidth: 800, clientHeight: 700 }), getPadding: () => ({ top, bottom }), getPitch: () => pitch, getVerticalFieldOfView: () => 36.87 }) as unknown as MlMap;

describe("the ground in view", () => {
  it("fills the picture up to the tilt of a phone, also under the radar's key", () => {
    for (const top of [0, 170, 250]) expect(groundTop(view(MAX_PITCH, top, 0))).toBe(0);
  });
  it("begins lower at the horizon, and lower still with the view's middle moved down", () => {
    const [free, covered] = [groundTop(view(70)), groundTop(view(70, 168, 12))];
    expect(free).toBeGreaterThan(20);
    expect(covered).toBeGreaterThan(free);
    expect(groundTop(view(66, 168, 12))).toBe(0);
  });
  it("begins where MapLibre draws it, not where that takes the view to end: rain is seen in the strip between", () => {
    // Read off a map of 703 pixels at 70 degrees (its farZ), where rain was drawn up to 57 and the view ended at 104.
    const map = { ...view(70, 168, 12), getContainer: () => ({ clientWidth: 824, clientHeight: 703 }) } as unknown as MlMap;
    expect(groundTop(map)).toBeCloseTo(56.5, 1);
    expect(groundBox(map)[0][1]).toBe(58);
  });
  it("is asked for from there down, and MapLibre's own answer stays where there is no horizon", () => {
    const asked: number[][] = [];
    const its = () => ({ setSouthWest: (p: number[]) => asked.push(p), setNorthEast: (p: number[]) => asked.push(p) });
    // North up: a pixel further down is further south.
    const on = (pitch: number) => Object.assign(view(pitch, 168, 12), { getBounds: its, unproject: ([x, y]: [number, number]) => ({ lng: x / 1000, lat: 40 - y / 1000 }) }) as unknown as MlMap;
    trueBounds(on(MAX_PITCH));
    const flat = on(MAX_PITCH);
    const back = trueBounds(flat);
    flat.getBounds();
    expect(asked).toEqual([]);
    back();
    expect(flat.getBounds).toBe(its);
    const far = on(70);
    trueBounds(far);
    far.getBounds();
    expect(asked[0]).toEqual([0, 39.3]);
    expect(asked[1]![0]).toBe(0.8);
    expect(asked[1]![1]).toBeCloseTo(40 - (Math.ceil(groundTop(far)) + 1) / 1000);
  });
});
