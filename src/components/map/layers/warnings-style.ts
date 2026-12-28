import type { Feature, FeatureCollection } from "geojson";
import type { ExpressionSpecification, LayerSpecification, LineLayerSpecification } from "maplibre-gl";
import { alertCategory, isOrder } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { casingFor, orderLine } from "@/lib/map-mark-colors";
import { byDanger, isTornadoNow, warningKind } from "@/lib/warning-advice";
import { thePainter } from "@/lib/zones/painter";

export const WARNINGS_SRC = "warnings";

/**
 * How a polygon is drawn. Official products have solid lines, since dashed means "not official" all over the app:
 * storm-based warnings bold in a white casing (dark around orange and yellow, which white would wash out);
 * zone/county products (watches, advisories, other countries' warnings) as a light wash with a thin edge; SPC/WPC
 * discussions and watch boxes as outlines with nothing inside; the spotter network's unofficial warnings dashed and
 * labelled "SPOTTER" so they can't be mistaken for the NWS's. "none": something else draws it (broadcast mode's own
 * marks), and only its clicks are taken here.
 *
 * Not by color alone: near enough (`NEAR`), a tornado warning's line is a double one, with its casing's color between.
 * What the authorities order (to leave, to stay inside: `isOrder`) lies in a broad band of its color, bold as a storm's,
 * whether it's for zones or drawn by hand: over every other area's line, and under the storms', which it would hide.
 * With the color-blind safe colors on, a flash flood warning's has ticks to its inside, too (./flood-ticks).
 */
type Look = "storm" | "area" | "outline" | "spotter" | "none";
const lookOf = (a: WeatherAlert, elsewhere?: ReadonlySet<string>): Look =>
  elsewhere?.has(a.event) && (a.source ?? "nws") === "nws" ? "none" : a.source === "spotter" ? "spotter" : a.category === "discussion" || (a.source === "spc" && a.area === false) ? "outline" : a.area ? "area" : "storm";
const LAYER_ORDER: Record<Look, number> = { area: 0, outline: 0, spotter: 1, storm: 2, none: 2 };

/** For what kills: as clear from afar as a warning. */
const LOUD = /^(?:Tornado|Severe Thunderstorm|Hurricane|Typhoon|Tropical Storm|Storm Surge) Watch$|^Tsunami/;
/**
 * Whose edges step back over the country (`width`): advisories, statements and most watches cover it zone by zone
 * on any winter day, and a storm warning has to be found between them. By name: the sea's are one category, whether
 * advisory or warning. No warning and nothing with "emergency" in its name is ever quiet.
 */
export function isQuiet({ event, category }: Pick<WeatherAlert, "event" | "category">): boolean {
  if (/warning|emergency|911/i.test(event) || LOUD.test(event)) return false;
  return /(?:Advisory|Statement|Watch)$/.test(event) || /^(?:adv|stat|wat)/.test(category ?? alertCategory(event));
}

/** The polygons as the map's layers read them (warnings-style). */
export function warningFeatures(alerts: WeatherAlert[], elsewhere?: ReadonlySet<string>): FeatureCollection {
  const feature = (a: WeatherAlert, look: Look, emergency = a.tags.some((t) => t.includes("EMERGENCY") || t === "PDS") ? 1 : 0): Feature => ({
    type: "Feature",
    geometry: a.geometry!,
    properties: {
      id: a.id,
      color: a.color,
      casing: casingFor(a.color),
      ...(isOrder(a.event) && { act: 1, ...orderLine(a.color) }),
      look,
      quiet: look === "area" && !emergency && isQuiet(a) ? 1 : 0,
      emergency,
      double: look === "storm" && warningKind(a) === "tornado" ? 1 : 0,
      order: LAYER_ORDER[look] * 10_000 + (isTornadoNow(a) ? 1_000 : 0) + a.rank,
      label: look === "spotter" ? `SPOTTER ${a.short ?? ""}`.trim() : "",
    },
  });
  // Areas under storm warnings, then low rank first, so the most dangerous polygons paint on top.
  const all = alerts
    .filter((a) => a.geometry)
    .map((a) => ({ a, look: lookOf(a, elsewhere) }))
    .sort((x, y) => LAYER_ORDER[x.look] - LAYER_ORDER[y.look] || byDanger(y.a, x.a));
  // One wash where areas overlap, and their borders once: drawn by zone as soon as the code for that is here.
  const areas = thePainter()?.paint(all, feature);
  return { type: "FeatureCollection", features: [...(areas ?? []), ...all.filter((x) => !areas || x.look !== "area").map(({ a, look }) => feature(a, look))] };
}

const EMERGENCY: ExpressionSpecification = ["==", ["get", "emergency"], 1];
const DOUBLE: ExpressionSpecification = ["==", ["get", "double"], 1];
const ACT: ExpressionSpecification = ["==", ["get", "act"], 1];
const QUIET: ExpressionSpecification = ["==", ["get", "quiet"], 1];
/** From this zoom a warning is large enough for a line that says more: smaller, it would be all edge. */
export const NEAR = 7;
/**
 * A width that grows from the far view, where warnings are small, to the near one, `extra` px more for the casing. Between
 * zoom 4 and 8 a quiet edge (`isQuiet`) comes up to any other's.
 */
const width = (extra: number, double = false): ExpressionSpecification => [
  "interpolate",
  ["linear"],
  ["zoom"],
  ...[4, 5, 8].flatMap((zoom) => {
    const near = Math.max(0, (zoom - 5) / 3);
    const w = (far: number, close: number) => far + (close - far) * near + extra * (0.8 + 0.2 * near);
    const storm = (more: number) => ["case", EMERGENCY, w(3.2, 4.8) + more * 1.5, w(2, 3.6) + more];
    // Two lines, and what's between them: each nearly as wide as another warning's only one.
    return [zoom, ["case", ACT, w(2, 3.6), ["match", ["get", "look"], "storm", double ? ["case", DOUBLE, storm(3.6), storm(0)] : storm(0), "outline", w(1.8, 2), ["case", QUIET, w(0.7 + (zoom - 4) / 8, 1.2), w(1.1, 1.2)]]]];
  }),
] as unknown as ExpressionSpecification;

/** Shapes of these looks. */
const only = (...looks: string[]): ExpressionSpecification => ["match", ["get", "look"], looks, true, false];

/** Pale as cream: half as strong, nothing would be left of these on a light map. */
const PALE = ["#ffe4b5", "#ffdab9", "#ffdead"];
/** How strong a line is. */
const edge = (dark: boolean): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 4, ["case", QUIET, dark ? 0.5 : ["match", ["get", "color"], PALE, 0.85, 0.5], only("area", "edge"), 0.85, 1], 7.5, ["case", only("area", "edge"), 0.85, 1]];

/** What's more dangerous lies on top, whenever it came. */
const ORDER: ExpressionSpecification = ["get", "order"];
const ORDER_LINE = { "line-sort-key": ORDER };

/** Stronger than any other, with the radar still to be read under it. */
const ACT_WASH = 0.16;
/**
 * How strong the wash over an area is. Near enough to be inside one it would only tint the whole map: the border stays. Of an order it stays: who is inside sees it at any zoom.
 */
const WASH: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 10, ["case", ACT, ACT_WASH, 0.09], 12, ["case", ACT, ACT_WASH, 0]];

/** A line of the warnings, as it is from afar and from `NEAR` on: the double one is wider from one zoom to the next, not little by little, or it would lie on the storm as a thick bar in between. */
const line = (id: string, extra: number, filter: ExpressionSpecification, color: unknown, opacity: unknown = 1): LayerSpecification[] =>
  [false, true].map((near) => ({
    id: near ? id : `${id}-far`,
    type: "line",
    source: WARNINGS_SRC,
    ...(near ? { minzoom: NEAR } : { maxzoom: NEAR }),
    filter,
    // The edges of zones come in pieces: round ends leave no notch between two.
    layout: { "line-join": "round", "line-cap": "round", ...ORDER_LINE },
    paint: { "line-color": color, "line-width": width(extra, near), "line-opacity": opacity } as LineLayerSpecification["paint"],
  }));
/** The layers whose filter is the selected one's id. */
export const SELECTED = ["warn-selected-edge", "warn-selected"].flatMap((id) => [id, `${id}-far`]);
/**
 * Lines over each other: areas', then orders', then storms', and a tornado warning's on top. Where an order shares an edge
 * with a storm's warning, its band still shows on both sides; the other way round nothing would be left of the storm's.
 * What only takes taps or is a wash has none.
 */
const STORM: ExpressionSpecification = ["all", ["!", ACT], ["!", DOUBLE], only("storm")];
const ORDERED: ExpressionSpecification = ["all", ACT, only("storm", "area", "edge")];
const NONE: ExpressionSpecification = ["==", ["get", "id"], ""];

/** Bottom to top. The looks are explained above; "held", "wash" and "edge" are an area's three parts (lib/zones/draw.ts). `dark`: for a dark map. */
export const warningLayers = (font: string[], dark = false): LayerSpecification[] => [
  {
    id: "warn-wash",
    type: "fill",
    source: WARNINGS_SRC,
    filter: only("wash", "area"),
    layout: { "fill-sort-key": ORDER },
    // Neighbors' washes meet in one line: smoothed on its own, each would leave a pale seam there.
    paint: { "fill-color": ["get", "color"], "fill-opacity": WASH, "fill-antialias": false },
  },
  {
    id: "warn-fill",
    type: "fill",
    source: WARNINGS_SRC,
    // An area's other parts lie over it: a tap finds each alert once.
    filter: ["!", only("wash", "edge")],
    layout: { "fill-sort-key": ORDER },
    paint: { "fill-color": ["get", "color"], "fill-opacity": ["match", ["get", "look"], "storm", ["case", ACT, ACT_WASH, 0.1], "spotter", 0.08, 0] },
  },
  // The selected one: a light band in a dark edge around its line, on any map.
  ...line("warn-selected-edge", 9, NONE, "#000000", 0.85),
  ...line("warn-selected", 6, NONE, "#ffffff"),
  ...line("warn-area", 0, ["all", ["!", ACT], only("area", "edge", "outline")], ["get", "color"], edge(dark)),
  {
    id: "warn-order-band",
    type: "line",
    source: WARNINGS_SRC,
    filter: ORDERED,
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 5, 8, 8, 18], "line-opacity": 0.5 },
  },
  ...line("warn-order-casing", 3, ORDERED, ["get", "casing"]),
  ...line("warn-order", 0, ORDERED, ["get", "line"]),
  ...line("warn-casing", 3, STORM, ["get", "casing"], 0.92),
  ...line("warn-line", 0, STORM, ["get", "color"]),
  ...line("warn-tornado-casing", 3, DOUBLE, ["get", "casing"], 0.92),
  ...line("warn-tornado", 0, DOUBLE, ["get", "color"]),
  {
    id: "warn-double",
    type: "line",
    source: WARNINGS_SRC,
    minzoom: NEAR,
    filter: DOUBLE,
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": ["get", "casing"], "line-width": ["case", EMERGENCY, 2.2, 1.6] },
  },
  {
    id: "warn-spotter-casing",
    type: "line",
    source: WARNINGS_SRC,
    filter: only("spotter"),
    layout: ORDER_LINE,
    paint: { "line-color": "#000", "line-width": 4.5, "line-opacity": 0.55 },
  },
  {
    id: "warn-spotter",
    type: "line",
    source: WARNINGS_SRC,
    filter: only("spotter"),
    layout: ORDER_LINE,
    paint: { "line-color": ["get", "color"], "line-width": 2.6, "line-dasharray": [2, 1.2] },
  },
  {
    id: "warn-spotter-label",
    type: "symbol",
    source: WARNINGS_SRC,
    filter: only("spotter"),
    layout: { "text-field": ["get", "label"], "text-font": font, "text-size": 11, "text-letter-spacing": 0.08, "text-allow-overlap": false },
    paint: { "text-color": "#fff", "text-halo-color": "#000", "text-halo-width": 1.5 },
  },
];
