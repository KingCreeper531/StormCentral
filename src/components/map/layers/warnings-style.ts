import type { FeatureCollection } from "geojson";
import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import { alertCategory } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { casingFor } from "@/lib/map-mark-colors";
import { byDanger, isTornadoNow } from "@/lib/warning-advice";

export const WARNINGS_SRC = "warnings";

/**
 * How a polygon is drawn. Official products have solid lines, since dashed means "not official" all over the app:
 * storm-based warnings bold in a white casing (dark around orange and yellow, which white would wash out);
 * zone/county products (watches, advisories, other countries' warnings) as a light wash with a thin edge; SPC/WPC
 * discussions and watch boxes as outlines with nothing inside; the spotter network's unofficial warnings dashed and
 * labelled "SPOTTER" so they can't be mistaken for the NWS's. "none": something else draws it (broadcast mode's own
 * marks), and only its clicks are taken here.
 */
type Look = "storm" | "area" | "outline" | "spotter" | "none";
const lookOf = (a: WeatherAlert, elsewhere?: ReadonlySet<string>): Look =>
  elsewhere?.has(a.event) && (a.source ?? "nws") === "nws" ? "none" : a.source === "spotter" ? "spotter" : a.category === "discussion" || (a.source === "spc" && a.area === false) ? "outline" : a.area ? "area" : "storm";
const LAYER_ORDER: Record<Look, number> = { area: 0, outline: 0, spotter: 1, storm: 2, none: 2 };
const SPOTTER_SHORT: Record<string, string> = {
  "Spotter Tornado Warning": "TOR",
  "Spotter Severe Thunderstorm Warning": "SVR",
  "Spotter Flash Flood Warning": "FFW",
  "Spotter Snow Squall Warning": "SQW",
  "Spotter Significant Weather Advisory": "SWA",
};

/** Watches for what kills: as clear from afar as a warning. */
const LOUD_WATCH = /^(?:Tornado|Severe Thunderstorm|Hurricane|Typhoon|Tropical Storm|Storm Surge|Tsunami) Watch$/;
/**
 * Whose edges step back over the country (`width`): advisories, statements and most watches cover it zone by zone
 * on any winter day, and a storm warning has to be found between them. By name: the sea's are one category, whether
 * advisory or warning. No warning and nothing with "emergency" in its name is ever quiet.
 */
export function isQuiet({ event, category }: Pick<WeatherAlert, "event" | "category">): boolean {
  if (/warning|emergency/i.test(event) || LOUD_WATCH.test(event)) return false;
  const kind = category ?? alertCategory(event);
  return kind === "advisory" || kind === "statement" || kind === "watch" || (kind === "marine" && /(?:Advisory|Statement|Watch)$/.test(event));
}

/** The polygons as the map's layers read them (warnings-style). */
export const warningFeatures = (alerts: WeatherAlert[], elsewhere?: ReadonlySet<string>): FeatureCollection => ({
  type: "FeatureCollection",
  // Areas under storm warnings, then low rank first, so the most dangerous polygons paint on top.
  features: alerts
    .filter((a) => a.geometry)
    .map((a) => ({ a, look: lookOf(a, elsewhere) }))
    .sort((x, y) => LAYER_ORDER[x.look] - LAYER_ORDER[y.look] || byDanger(y.a, x.a))
    .map(({ a, look }) => ({
      type: "Feature",
      geometry: a.geometry!,
      properties: {
        id: a.id,
        color: a.color,
        casing: casingFor(a.color),
        look,
        quiet: look === "area" && isQuiet(a) ? 1 : 0,
        emergency: a.tags.some((t) => t.includes("EMERGENCY") || t === "PDS") ? 1 : 0,
        order: LAYER_ORDER[look] * 10_000 + (isTornadoNow(a) ? 1_000 : 0) + a.rank,
        label: look === "spotter" ? `SPOTTER ${SPOTTER_SHORT[a.event] ?? ""}`.trim() : "",
      },
    })),
});

const EMERGENCY: ExpressionSpecification = ["==", ["get", "emergency"], 1];
const QUIET: ExpressionSpecification = ["==", ["get", "quiet"], 1];
/**
 * A width that grows from the far view, where warnings are small, to the near one, `extra` px more for the casing. Between
 * zoom 4 and 8 a quiet edge (`isQuiet`) comes up to any other's.
 */
const width = (extra: number): ExpressionSpecification => [
  "interpolate",
  ["linear"],
  ["zoom"],
  ...[4, 5, 8].flatMap((zoom) => {
    const near = Math.max(0, (zoom - 5) / 3);
    const w = (far: number, close: number) => far + (close - far) * near + extra * (0.8 + 0.2 * near);
    return [zoom, ["match", ["get", "look"], "storm", ["case", EMERGENCY, w(3.2, 4.8), w(2, 3.6)], "outline", w(1.8, 2), ["case", QUIET, w(0.7 + (zoom - 4) / 8, 1.2), w(1.1, 1.2)]]];
  }),
] as unknown as ExpressionSpecification;
const EDGE: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 4, ["match", ["get", "look"], "area", ["case", QUIET, 0.5, 0.85], 1], 7.5, ["match", ["get", "look"], "area", 0.85, 1]];

/** What's more dangerous lies on top, whenever it came. */
const ORDER: ExpressionSpecification = ["get", "order"];
const ORDER_LINE = { "line-sort-key": ORDER };

/** Bottom to top. The looks are explained above. */
export const warningLayers = (font: string[]): LayerSpecification[] => [
  {
    id: "warn-fill",
    type: "fill",
    source: WARNINGS_SRC,
    layout: { "fill-sort-key": ORDER },
    paint: { "fill-color": ["get", "color"], "fill-opacity": ["match", ["get", "look"], "storm", 0.1, "area", 0.09, "spotter", 0.08, 0] },
  },
  {
    id: "warn-casing",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "storm"],
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": ["get", "casing"], "line-width": width(3), "line-opacity": 0.92 },
  },
  // The selected one: a light band in a dark edge around its line, on any map.
  {
    id: "warn-selected-edge",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "id"], ""],
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": "#000000", "line-width": width(9), "line-opacity": 0.85 },
  },
  {
    id: "warn-selected",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "id"], ""],
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": "#ffffff", "line-width": width(6) },
  },
  {
    id: "warn-line",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["match", ["get", "look"], ["storm", "area", "outline"], true, false],
    layout: { "line-join": "round", ...ORDER_LINE },
    paint: { "line-color": ["get", "color"], "line-width": width(0), "line-opacity": EDGE },
  },
  {
    id: "warn-spotter-casing",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "spotter"],
    layout: ORDER_LINE,
    paint: { "line-color": "#000", "line-width": 4.5, "line-opacity": 0.55 },
  },
  {
    id: "warn-spotter",
    type: "line",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "spotter"],
    layout: ORDER_LINE,
    paint: { "line-color": ["get", "color"], "line-width": 2.6, "line-dasharray": [2, 1.2] },
  },
  {
    id: "warn-spotter-label",
    type: "symbol",
    source: WARNINGS_SRC,
    filter: ["==", ["get", "look"], "spotter"],
    layout: { "text-field": ["get", "label"], "text-font": font, "text-size": 11, "text-letter-spacing": 0.08, "text-allow-overlap": false },
    paint: { "text-color": "#fff", "text-halo-color": "#000", "text-halo-width": 1.5 },
  },
];
