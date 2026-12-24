import type { Map as MlMap } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { tvsParts } from "@/lib/tvs-marks";
import { DEBRIS, tvsOnMap } from "./tvs-on-map";

const container = { clientWidth: 1200, clientHeight: 800, getBoundingClientRect: () => ({ left: 0, top: 0 }), querySelectorAll: () => [] };
const map = { getContainer: () => container, project: ([lon, lat]: [number, number]) => ({ x: 600 + (lon + 101) * 100, y: 400 - (lat - 40) * 100 }) } as unknown as MlMap;
const storm = { id: "GLD-N1", tvs: "TVS" as const, lat: 40, lon: -101 };

describe("a rotation's triangle next to tornado debris", () => {
  it.each([[40, -101], [40.03, -101.05], [39.9, -100.98]])("leaves the debris its sign and its word (debris at %s, %s)", (lat, lon) => {
    const [s] = tvsOnMap(map, { detections: [storm], marks: [], place: null, debris: [{ lat, lon }] });
    const { x, y } = map.project([lon, lat]);
    const signs = [{ x: x - DEBRIS.r / 2, y: y - DEBRIS.r / 2, w: DEBRIS.r, h: DEBRIS.r }, { x: x - DEBRIS.word.w / 2, y: y + DEBRIS.r, ...DEBRIS.word }];
    for (const p of tvsParts(s!)) for (const r of signs) expect(p.x < r.x + r.w && r.x < p.x + p.w && p.y < r.y + r.h && r.y < p.y + p.h).toBe(false);
  });
  it("stays where the radar found the rotation without any", () => {
    expect(tvsOnMap(map, { detections: [storm], marks: [], place: null })[0]!.off).toEqual({ x: 0, y: 0 });
  });
});
