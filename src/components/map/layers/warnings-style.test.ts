import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { HAZARD_COLORS, isOrder } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { contrast } from "@/lib/map-mark-colors";
import { evaluate } from "@/lib/map/paint2d";
import { apart, blend, rgb } from "@/lib/radar/eyes.fixture";
import { FAMILIES } from "@/lib/radar/products";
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
        expect(Object.values(px("warn-tornado", zoom, tornado)).slice(1), `zoom ${zoom}`).toEqual([plain]);
        expect(plain).toBeLessThan(3.1);
      }
    });

    it("none is ever paler than a plain one, and an emergency is the boldest", () => {
      for (const zoom of [7, 7.5, 8, 9, 14]) {
        const lineOf = (at: number, a: Partial<WeatherAlert>) => (px("warn-line", at, a)["warn-line"] ?? px("warn-tornado", at, a)["warn-tornado"])!;
        const red = (a = {}) => lineOf(zoom, a) - (px("warn-double", zoom, a)["warn-double"] ?? 0);
        expect(red(tornado), `zoom ${zoom}`).toBeGreaterThan(1.4 * red());
        expect(red(observed)).toBe(red(tornado));
        expect(red(pds)).toBeGreaterThan(1.4 * red(tornado));
        // The casing and the selected one's band go along.
        for (const [a, id] of [[{}, "warn-casing"], [tornado, "warn-tornado-casing"], [pds, "warn-tornado-casing"]] as const) expect(px(id, zoom, a)[id]! - lineOf(zoom, a)).toBeGreaterThan(2.79);
      }
      expect(SELECTED.map((id) => warningLayers([]).some((l) => l.id === id))).toEqual([true, true, true, true]);
    });

    describe("an order to leave or to stay inside", () => {
      const ORDERS = Object.keys(HAZARD_COLORS).filter(isOrder);
      const props = (event: string, more = {}) => warningFeatures([alert(event, { event, color: HAZARD_COLORS[event]!, area: true, ...more })]).features[0]!.properties!;
      const drawn = (p: Record<string, unknown>, zoom: number) => warningLayers([]).filter((l) => zoom >= (l.minzoom ?? 0) && zoom < (l.maxzoom ?? 25) && evaluate((l as { filter?: unknown }).filter, { zoom, props: p, type: "Polygon" }));

      it("is as bold as a storm's warning, whether drawn by hand or for zones, with a band no other has", () => {
        expect(ORDERS).toEqual(["Shelter In Place Warning", "Evacuation Immediate", "Civil Danger Warning", "Nuclear Power Plant Warning", "Radiological Hazard Warning", "Hazardous Materials Warning", "Fire Warning", "Civil Emergency Message", "Law Enforcement Warning", "Local Area Emergency"]);
        for (const zoom of [5, 7, 9, 14]) {
          const [storm] = Object.values(px("warn-line", zoom));
          for (const more of [{}, { area: false }]) {
            const p = props("Evacuation Immediate", more);
            const width = (id: string) => evaluate((drawn(p, zoom).find((l) => l.id.replace("-far", "") === id)!.paint as Record<string, unknown>)["line-width"], { zoom, props: p, type: "Polygon" }) as number;
            expect(width("warn-order")).toBe(storm);
            expect(width("warn-order-casing")).toBeGreaterThan(storm! + 2.3);
            expect(width("warn-order-band")).toBeGreaterThan(width("warn-order-casing") + 2);
            expect(drawn(p, zoom).filter((l) => l.type === "line")).toHaveLength(3);
          }
        }
        for (const event of ["Severe Thunderstorm Warning", "Flash Flood Warning", "Tornado Warning", "Winter Storm Warning"]) expect(drawn(props(event, { area: false }), 9).map((l) => l.id).join(), event).not.toMatch(/order/);
      });

      it("never hides a storm's warning with the same edge, nor is hidden by one", () => {
        /** The color on top at some px from an edge that all of these share. */
        const top = (all: Partial<WeatherAlert>[], zoom: number, off: number) => {
          const { features } = warningFeatures(all.map((a) => alert(a.event!, { color: HAZARD_COLORS[a.event!]!, ...a })));
          let color: unknown;
          for (const l of warningLayers([]))
            for (const { properties: p } of features) {
              const [at, paint] = [{ zoom, props: p!, type: "Polygon" as const }, l.paint as Record<string, unknown>];
              if (l.type !== "line" || zoom < (l.minzoom ?? 0) || zoom >= (l.maxzoom ?? 25) || !evaluate(l.filter, at)) continue;
              if ((evaluate(paint["line-width"], at) as number) / 2 > off) color = evaluate(paint["line-color"], at);
            }
          return color;
        };
        const order = { event: "Evacuation Immediate", area: true };
        for (const zoom of [5, 7, 8, 9, 14])
          for (const storm of [{ event: "Flash Flood Warning" }, { event: "Flash Flood Warning", tags: ["FLASH FLOOD EMERGENCY"] }, { event: "Severe Thunderstorm Warning" }, tornado, pds]) {
            const seen = Array.from({ length: 40 }, (_, i) => top([order, storm], zoom, i / 4));
            const px = (color: string) => seen.filter((c) => c === color).length / 4;
            // On each side of the edge.
            expect(px(HAZARD_COLORS[storm.event]!), `${storm.event}, zoom ${zoom}`).toBeGreaterThanOrEqual(0.9);
            expect(px(HAZARD_COLORS[order.event]!), `the order beside ${storm.event}, zoom ${zoom}`).toBeGreaterThanOrEqual(1);
          }
        // An area's edge gives way to it.
        expect(top([order, { event: "Winter Storm Warning", area: true }], 9, 0)).toBe(props("Evacuation Immediate").line);
      });

      it("has a line that can be seen on a light map and in its edging, and the weather service's own color around it", () => {
        for (const event of ORDERS) {
          const p = props(event) as { color: string; line: string; casing: string };
          expect(p.color, event).toBe(HAZARD_COLORS[event]);
          expect(contrast(p.line, "#fafaf8"), event).toBeGreaterThanOrEqual(3);
          expect(contrast(p.line, p.casing), event).toBeGreaterThanOrEqual(3);
        }
        expect(ORDERS.filter((event) => props(event).casing !== "#000000")).toEqual(["Nuclear Power Plant Warning", "Radiological Hazard Warning", "Hazardous Materials Warning"]);
        // By color it's another than a severe one's, but not by much to an eye without red: that's what the band is for.
        for (const eyes of ["usual", "protan", "deutan"] as const) expect(apart(rgb(props("Evacuation Immediate").line as string), rgb(HAZARD_COLORS["Severe Thunderstorm Warning"]!), eyes), eyes).toBeGreaterThan(15);
      });

      it("keeps its wash at every zoom, and the radar's colors stay apart under it", () => {
        const wash = warningLayers([]).find((l) => l.id === "warn-wash")!.paint as Record<string, unknown>;
        const strength = (event: string, zoom: number) => evaluate(wash["fill-opacity"], { zoom, props: props(event), type: "Polygon" }) as number;
        for (const zoom of [4, 10, 12, 16]) {
          expect(strength("Evacuation Immediate", zoom)).toBeGreaterThan(1.5 * strength("Wind Advisory", 4));
          expect(strength("Evacuation Immediate", zoom)).toBeLessThan(0.2);
        }
        expect(strength("Wind Advisory", 12)).toBe(0);
        const scale = FAMILIES.reflectivity.legend.map((l) => rgb(l.color));
        const under = (c: readonly number[]) => blend(c, rgb(HAZARD_COLORS["Evacuation Immediate"]!), strength("Evacuation Immediate", 9));
        scale.slice(1).forEach((c, i) => expect(apart(under(c), under(scale[i]!), "usual")).toBeGreaterThan(0.7 * apart(c, scale[i]!, "usual")));
      });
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
