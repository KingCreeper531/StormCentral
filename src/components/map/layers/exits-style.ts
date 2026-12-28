import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";

export const EXITS_SRC = "exits";
export const STRETCH_SRC = "warned-stretch";
/**
 * Exits show from here. While a sudden storm's warning is open they come farther out: its text names them. A river's flood
 * or a day of wind doesn't, and in a city a dozen numbers would cover the map for nothing.
 */
const EXITS_QUIET = 12;
const EXITS_OPEN = 10.5;
export const exitsFrom = (event: string | undefined) => (/^(tornado|severe thunderstorm|flash flood|snow squall|dust storm|extreme wind) warning$/i.test(event ?? "") ? EXITS_OPEN : EXITS_QUIET);

const width = (add: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 7, 2 + add, 11, 4 + add, 14, 7 + add];

/** The stretch an open warning names: a line with an edge along the road. */
export const stretchLayers = (): LayerSpecification[] =>
  (["warned-stretch-edge", "warned-stretch"] as const).map((id, i) => ({ id, type: "line", source: STRETCH_SRC, layout: { "line-join": "round", "line-cap": i ? "butt" : "square" }, paint: { "line-width": width(i ? 0 : 3) } }));

/** "Exit 120", as the signs say it: a number alone would look like a road's. */
export const exitText = (word: string): ExpressionSpecification => ["concat", word, " ", ["get", "exit"]];
export const exitLayers = (font: string[]): LayerSpecification[] => [
  {
    id: EXITS_SRC,
    type: "symbol",
    source: EXITS_SRC,
    minzoom: EXITS_QUIET,
    layout: {
      "text-field": exitText("Exit"),
      "text-font": font,
      "text-size": ["interpolate", ["linear"], ["zoom"], 10.5, 10.5, 14, 12.5],
      "text-variable-anchor": ["left", "right", "top", "bottom"],
      "text-radial-offset": 0.7,
      "text-justify": "auto",
      "text-padding": 4,
    },
    paint: { "text-halo-width": 1.8, "text-halo-blur": 0.2 },
  },
];
