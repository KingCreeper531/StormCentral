import { describe, expect, it } from "vitest";
import { warningLayers } from "@/components/map/layers/warnings-style";
import { HAZARD_COLORS } from "@/lib/alerts";
import { evaluate, paintLayer, type Shape } from "./paint2d";
import type { BaseLayer } from "./style";

/** What was drawn, in order. */
function canvas() {
  const drawn: { how: string; color: unknown; width?: number; alpha: number; dash?: number[]; points: number }[] = [];
  let points = 0;
  const ctx = {
    globalAlpha: 1, fillStyle: "", strokeStyle: "", lineWidth: 0, dash: [] as number[],
    beginPath: () => void (points = 0),
    moveTo: () => void points++,
    lineTo: () => void points++,
    closePath: () => {},
    setLineDash(d: number[]) { this.dash = d; },
    fill() { drawn.push({ how: "fill", color: this.fillStyle, alpha: this.globalAlpha, points }); },
    stroke() { drawn.push({ how: "line", color: this.strokeStyle, width: this.lineWidth, alpha: this.globalAlpha, dash: this.dash, points }); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}
const shape = (props: Record<string, unknown>, type: Shape["type"] = "Polygon"): Shape => ({ type, props, trace: (c) => (c.moveTo(0, 0), c.lineTo(1, 1)) });
const at = (zoom: number, props: Record<string, unknown> = {}) => ({ zoom, props, type: "Polygon" as const });

describe("evaluate", () => {
  it("reads the filters and sizes CARTO's style has", () => {
    const states = ["any", ["all", ["==", ["get", "kind_detail"], 4], [">=", ["zoom"], 6]], ["all", ["==", ["get", "kind"], "macroregion"], ["<", ["zoom"], 6]]];
    expect([5, 6].map((z) => evaluate(states, at(z, { kind_detail: 4 })))).toEqual([false, true]);
    expect(evaluate(["in", ["get", "kind"], ["literal", ["stream", "canal"]]], at(6, { kind: "canal" }))).toBe(true);
    const width = { stops: [[4, 0.5], [7, 1], [8, 1], [9, 1.2]] };
    expect([3, 4, 5.5, 7.5, 12].map((z) => evaluate(width, at(z)))).toEqual([0.5, 0.5, 0.75, 1, 1.2]);
    expect(evaluate({ stops: [[4, "#aaa"], [6, "#bbb"]] }, at(5.9))).toBe("#aaa");
    expect(evaluate({ base: 2, stops: [[0, 0], [2, 3]] }, at(1))).toBe(1);
    expect(evaluate(["step", ["zoom"], "a", 5, "b", 7, "c"], at(6))).toBe("b");
    expect(() => evaluate(["within", {}], at(6))).toThrow();
  });
});

describe("paintLayer", () => {
  const warning = (look: string, emergency = 0, quiet = 0) => shape({ id: "1", color: "#ff0000", casing: "#ffffff", look, emergency, quiet });
  const paint = (shapes: Shape[], zoom = 8) => {
    const c = canvas();
    for (const l of warningLayers([])) paintLayer(c.ctx, l as unknown as BaseLayer, shapes, zoom);
    return c.drawn;
  };

  it("draws every kind of warning as the map's own layers say", () => {
    // Bold in a white casing; bolder for an emergency; thinner from afar.
    expect(paint([warning("storm")]).map(({ how, color, width, alpha }) => ({ how, color, width, alpha }))).toEqual([
      { how: "fill", color: "#ff0000", width: undefined, alpha: 0.1 },
      { how: "line", color: "#ffffff", width: 6.6, alpha: 0.92 },
      { how: "line", color: "#ff0000", width: 3.6, alpha: 1 },
    ]);
    expect(paint([warning("storm", 1)]).at(-1)!.width).toBe(4.8);
    expect(paint([warning("storm")], 5).at(-1)!.width).toBe(2);
    // A tornado's double line, from where the map has it.
    const tornado = shape({ id: "1", color: "#ff0000", casing: "#ffffff", look: "storm", emergency: 0, quiet: 0, double: 1 });
    expect(paint([tornado]).filter((d) => d.how === "line").map((d) => [d.color, Number(d.width!.toFixed(1))])).toEqual([["#ffffff", 10.2], ["#ff0000", 7.2], ["#ffffff", 1.6]]);
    expect(paint([tornado], 6.5)).toEqual(paint([warning("storm")], 6.5));
    // Watches and advisories: a light wash with a thin edge. Discussions: an outline, nothing inside.
    expect(paint([warning("area")]).map((d) => [d.how, d.width])).toEqual([["fill", undefined], ["line", 1.2]]);
    expect(paint([warning("outline")]).map((d) => [d.how, d.width])).toEqual([["line", 2]]);
    // An advisory's edge steps back from afar, and no other's does.
    const edge = (zoom: number, quiet: number) => paint([warning("area", 0, quiet)], zoom).filter((d) => d.how === "line").map((d) => [d.width, d.alpha].map((n) => Number(n!.toFixed(3))))[0];
    expect([3, 4, 7.5, 8, 12].map((z) => edge(z, 1))).toEqual([[0.7, 0.5], [0.7, 0.5], [1.137, 0.85], [1.2, 0.85], [1.2, 0.85]]);
    expect([4, 5, 6.5, 8].map((z) => edge(z, 0))).toEqual([[1.1, 0.85], [1.1, 0.85], [1.15, 0.85], [1.2, 0.85]]);
    expect([4, 6.5, 8].map((z) => paint([warning("storm")], z).at(-1)!).map((d) => [Number(d.width!.toFixed(3)), d.alpha])).toEqual([[2, 1], [2.8, 1], [3.6, 1]]);
    // The palest keep their strength on a light map, where nothing would be left of them.
    const pale = (color: string, dark: boolean) => {
      const c = canvas();
      for (const l of warningLayers([], dark)) paintLayer(c.ctx, l as unknown as BaseLayer, [shape({ id: "1", color, casing: "#000000", look: "area", emergency: 0, quiet: 1 })], 4);
      return c.drawn.find((d) => d.how === "line")!.alpha;
    };
    for (const event of ["Special Weather Statement", "Storm Watch", "Marine Weather Statement", "Fire Weather Watch"]) expect([pale(HAZARD_COLORS[event]!, false), pale(HAZARD_COLORS[event]!, true)], event).toEqual([0.85, 0.5]);
    expect(pale(HAZARD_COLORS["Wind Advisory"]!, false)).toBe(0.5);
    // Not official: dashed.
    expect(paint([warning("spotter")]).at(-1)!.dash).toEqual([5.2, 3.12]);
    // What something else draws.
    expect(paint([warning("none")])).toEqual([]);
  });

  it("puts what looks the same into one path, unless it can be seen through", () => {
    const water: BaseLayer = { id: "water", type: "fill", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#001122" } };
    const lakes = [shape({}), shape({}), shape({}, "LineString")];
    const c = canvas();
    paintLayer(c.ctx, water, lakes, 6);
    expect(c.drawn).toEqual([{ how: "fill", color: "#001122", alpha: 1, points: 4 }]);
    expect(paint([warning("area"), warning("area")]).length).toBe(4);
  });

  it("leaves out hidden layers, other zooms and what it can't read", () => {
    const line: BaseLayer = { id: "l", type: "line", minzoom: 9, paint: { "line-color": "#123456" } };
    const c = canvas();
    paintLayer(c.ctx, line, [shape({}, "LineString")], 8.9);
    paintLayer(c.ctx, { ...line, minzoom: 0, layout: { visibility: "none" } }, [shape({}, "LineString")], 8);
    paintLayer(c.ctx, { ...line, minzoom: 0, paint: { "line-color": ["rgb", 1, 2, 3] } }, [shape({}, "LineString")], 8);
    expect(c.drawn).toEqual([]);
  });
});
