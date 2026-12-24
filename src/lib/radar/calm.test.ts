import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import type { StormReport } from "../feeds/storm-reports";
import { layersOf } from "@/hooks/use-calm-map";
import { useAppStore } from "@/store/app-store";
import { calmMap, calmPosts, calmReports, calmRotations, calmSigns } from "./calm";

const box = { type: "Polygon" as const, coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 36], [-98, 35]]] };
const alert = (event: string, tags: string[] = [], geometry: WeatherAlert["geometry"] = box) => ({ event, tags, geometry, source: "nws", severity: "Extreme" }) as unknown as WeatherAlert;
const IN = { lat: 35.5, lon: -97.5 }, OUT = { lat: 35.5, lon: -96 };

describe("the calm map", () => {
  it("is for red warnings only", () => {
    expect(calmMap([alert("Tornado Warning")])).not.toBeNull();
    expect(calmMap([alert("Flash Flood Warning", ["FLASH FLOOD EMERGENCY"])])).not.toBeNull();
    for (const e of ["Severe Thunderstorm Warning", "Flash Flood Warning", "Tornado Watch"]) expect(calmMap([alert(e)]), e).toBeNull();
    expect(calmMap([])).toBeNull();
  });
  it("never puts away a tornado or a funnel cloud reported inside the warning, or a rotation the radar found there", () => {
    const calm = calmMap([alert("Tornado Warning"), alert("Flood Watch", [], null)])!;
    const report = (kind: string, at = IN) => ({ kind, ...at }) as StormReport;
    expect(calmReports(["tornado", "funnel", "hail", "wind", "flood"].map((k) => report(k)), calm).map((r) => r.kind)).toEqual(["tornado", "funnel"]);
    expect(calmReports([report("tornado", OUT)], calm)).toEqual([]);
    expect(calmPosts([{ category: "tornado", ...IN }, { category: "hail", ...IN }, { category: "tornado", ...OUT }], calm)).toHaveLength(1);
    const found = [{ id: "in", ...IN }, { id: "out", ...OUT }, { id: "coming", ...OUT }];
    expect(calmRotations(found, calm, new Set(["coming"])).map((c) => c.id)).toEqual(["in", "coming"]);
  });
  it("keeps them everywhere when the warning has no drawn area", () => {
    const calm = calmMap([alert("Tornado Warning", [], null)])!;
    expect(calmReports([{ kind: "tornado", ...OUT } as StormReport], calm)).toHaveLength(1);
  });
});

it("hospitals stay on the map, for who has them on, and no other place", () => {
  expect(calmSigns(["hospital", "airport", "school"])).toEqual(["hospital"]);
  expect(calmSigns(["airport", "school"])).toEqual([]);
});

it("switching on hospitals, schools or airports counts as turning on a layer, which brings the whole map back", () => {
  const { radar } = useAppStore.getInitialState();
  expect(layersOf({ ...radar, placeSigns: ["school"] })).not.toBe(layersOf({ ...radar, placeSigns: [] }));
  expect(layersOf({ ...radar, opacity: 0.123 })).toBe(layersOf(radar));
});
