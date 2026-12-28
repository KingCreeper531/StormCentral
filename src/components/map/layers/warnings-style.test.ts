import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { HAZARD_COLORS } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { evaluate } from "@/lib/map/paint2d";
import { floodFeatures, tickLayers, TICKS_SRC } from "./flood-ticks";
import { NEAR, SELECTED, warningFeatures, warningLayers, WARNINGS_SRC } from "./warnings-style";

const alert = (id: string, a: Partial<WeatherAlert>) => ({ id, event: id, color: "#ff0000", tags: [], rank: 0, geometry: { type: "Polygon", coordinates: [] }, ...a }) as unknown as WeatherAlert;

describe("the warnings on the map", () => {
  it("lie by danger, not by when they came: later ones are added behind the others (lib/map/feature-steps)", () => {
    const { features } = warningFeatures([
      alert("Tornado Warning", { rank: 90, tags: ["TORNADO EMERGENCY"] }),
      alert("Wind Advisory", { rank: 20, area: true }),
      alert("Severe Thunderstorm Warning", { rank: 60 }),
      alert("Tornado Watch", { rank: 95, area: true }),
    ]);
    const order = features.map((f) => f.properties!.order as number);
    expect(features.map((f) => f.properties!.id)).toEqual(["Wind Advisory", "Tornado Watch", "Severe Thunderstorm Warning", "Tornado Warning"]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(4);
    for (const l of warningLayers([])) if (l.type !== "symbol") expect((l.layout as Record<string, unknown>)[`${l.type}-sort-key`], l.id).toEqual(["get", "order"]);
  });

  it("have a tornado that is there on top of a flash flood emergency, as every list does", () => {
    const { features } = warningFeatures([alert("Tornado Warning", { rank: 130, tags: ["OBSERVED"] }), alert("Flash Flood Warning", { rank: 150, tags: ["FLASH FLOOD EMERGENCY"] })]);
    expect(features.map((f) => f.properties!.id)).toEqual(["Flash Flood Warning", "Tornado Warning"]);
    expect(features[1]!.properties!.order).toBeGreaterThan(features[0]!.properties!.order as number);
  });

  it("step back from afar by name, and never a warning", () => {
    const quiet = (event: string, more = {}) => warningFeatures([alert(event, { area: true, ...more })]).features[0]!.properties!.quiet === 1;
    const [warnings, rest] = [Object.keys(HAZARD_COLORS).filter((e) => /Warning|Emergency|Evacuation/.test(e)), ["Tornado Watch", "Severe Thunderstorm Watch", "Hurricane Watch", "Typhoon Watch", "Tropical Storm Watch", "Storm Surge Watch", "Tsunami Watch", "Tsunami Advisory", "911 Telephone Outage"]];
    expect(warnings.length).toBeGreaterThan(40);
    expect([...warnings, ...rest].filter((e) => quiet(e))).toEqual([]);
    expect(["Winter Weather Advisory", "Wind Advisory", "Special Weather Statement", "Flood Watch", "Winter Storm Watch", "Small Craft Advisory", "Gale Watch", "Marine Weather Statement"].filter((e) => !quiet(e))).toEqual([]);
    // A name nobody here knows is one to act on, and a storm's own outline stays bold.
    expect(quiet("Dam Break Emergency")).toBe(false);
    expect([[], ["FLASH FLOOD EMERGENCY"], ["TORNADO EMERGENCY"], ["PDS"]].map((tags) => quiet("Severe Weather Statement", { tags }))).toEqual([true, false, false, false]);
    expect(quiet("Special Weather Statement", { area: false })).toBe(false);
  });

  describe("are told apart by more than their color", () => {
    /** The widths of the lines that are drawn at a zoom, by layer. */
    const px = (id: string, zoom: number, a: Partial<WeatherAlert> = {}) => {
      const props = { ...warningFeatures([alert(a.event ?? "Severe Thunderstorm Warning", a)]).features[0]!.properties! };
      return Object.fromEntries(
        warningLayers([])
          .filter((l) => l.type === "line" && l.id.startsWith(id) && zoom >= (l.minzoom ?? 0) && zoom < (l.maxzoom ?? 25) && evaluate(l.filter, { zoom, props, type: "Polygon" }))
          .map((l) => [l.id, evaluate((l.paint as Record<string, unknown>)["line-width"], { zoom, props, type: "Polygon" }) as number]),
      );
    };
    const tornado = { event: "Tornado Warning" };
    const [observed, pds] = [{ ...tornado, tags: ["OBSERVED"] }, { ...tornado, tags: ["PDS"] }];

    it("a tornado warning has a double line, near enough to see it, and no other has", () => {
      expect(px("warn-double", NEAR, tornado)).toEqual({ "warn-double": 1.6 });
      expect(px("warn-double", NEAR - 0.01, tornado)).toEqual({});
      for (const event of ["Severe Thunderstorm Warning", "Flash Flood Warning", "Special Marine Warning", "Snow Squall Warning"]) expect(px("warn-double", 9, { event }), event).toEqual({});
      // The country's list draws a watch, and another country's warning for a region, as areas; the spotters' are dashed.
      for (const a of [{ event: "Tornado Watch" }, { ...tornado, area: true }, { event: "Spotter Tornado Warning", source: "spotter" as const }]) expect(px("warn-double", 9, a)).toEqual({});
    });

    it("from afar all lines are as they were, with no thick bar on the way in", () => {
      for (const zoom of [4, 5, 6, 6.99]) {
        const [plain] = Object.values(px("warn-line", zoom));
        expect(Object.values(px("warn-line", zoom, tornado)), `zoom ${zoom}`).toEqual([plain]);
        expect(plain).toBeLessThan(3.1);
      }
    });

    it("none is ever paler than a plain one, and an emergency is the boldest", () => {
      for (const zoom of [7, 7.5, 8, 9, 14]) {
        const red = (a = {}) => px("warn-line", zoom, a)["warn-line"]! - (px("warn-double", zoom, a)["warn-double"] ?? 0);
        expect(red(tornado), `zoom ${zoom}`).toBeGreaterThan(1.4 * red());
        expect(red(observed)).toBe(red(tornado));
        expect(red(pds)).toBeGreaterThan(1.4 * red(tornado));
        // The casing and the selected one's band go along.
        for (const a of [{}, tornado, pds]) for (const [id, more] of [["warn-casing", 3]] as const) expect(px(id, zoom, a)[id]! - px("warn-line", zoom, a)["warn-line"]!).toBeGreaterThan(more - 0.21);
      }
      expect(SELECTED.map((id) => warningLayers([]).some((l) => l.id === id))).toEqual([true, true, true, true]);
    });

    it("only a flash flood warning with an outline of its own has ticks", () => {
      const flood = { event: "Flash Flood Warning" };
      const all = [alert("flood", flood), alert("tornado", tornado), alert("river", { event: "Flood Warning" }), alert("area", { ...flood, area: true }), alert("watch", { event: "Flash Flood Watch", area: true }), alert("nowhere", { ...flood, geometry: null })];
      expect(floodFeatures(all).features.map((f) => f.properties!.id)).toEqual(["flood"]);
    });

    it("a flash flood warning's ticks lie in the middle of their edging, one for one", () => {
      const [casing, ticks] = tickLayers().map((l) => l.paint as Record<string, unknown>) as [Record<string, unknown>, Record<string, unknown>];
      for (const zoom of [7, 7.5, 9])
        for (const emergency of [0, 1]) {
          const at = { zoom, type: "Polygon" as const, props: { emergency } };
          const of = (paint: Record<string, unknown>) => {
            const [width, offset] = [evaluate(paint["line-width"], at) as number, evaluate(paint["line-offset"], at) as number];
            const dash = (paint["line-dasharray"] as number[]).map((n) => n * width);
            return { width, offset, tick: dash[0]! + dash[2]!, step: dash.reduce((a, b) => a + b) };
          };
          const [around, tick] = [of(casing), of(ticks)];
          expect(around.offset).toBe(tick.offset);
          expect(around.step).toBeCloseTo(tick.step, 6);
          expect(around.width).toBeGreaterThan(tick.width + 2);
          expect(around.tick).toBeGreaterThan(tick.tick + 2);
          expect(tick.offset).toBeGreaterThan(0);
        }
    });
  });

  it("make a style MapLibre takes: they're added unchecked", () => {
    const style = { version: 8 as const, glyphs: "https://x/{fontstack}/{range}.pbf", sources: { [WARNINGS_SRC]: { type: "geojson" as const, promoteId: "id", data: { type: "FeatureCollection" as const, features: [] } }, [TICKS_SRC]: { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } } }, layers: [...warningLayers(["Open Sans Regular"]), ...tickLayers()] };
    expect(validateStyleMin(style as Parameters<typeof validateStyleMin>[0])).toEqual([]);
  });
});
