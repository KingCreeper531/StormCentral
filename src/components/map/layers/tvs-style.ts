import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import { TVS_BOX, TVS_RING } from "./mark-images";

export const TVS_SRC = "tvs";
export const TVS_LAYER = "tvs-mark";

/** The word's size, and the sides of the triangle it may stand on, the best first. */
const WORD_SIZE = 12;
const SIDES = ["right", "left", "below", "belowRight", "belowLeft", "above"] as const;
export type Side = (typeof SIDES)[number];
/** Beside a triangle's image: closer, and the two would count as touching. */
function spots(sides: readonly Side[], box: number): ExpressionSpecification {
  const x = (box / 2 + 0.5) / WORD_SIZE;
  // A line of text counts as a little taller than its letters.
  const y = (box / 2 + 4.2) / WORD_SIZE;
  const at = { right: ["left", [x, 0]], left: ["right", [-x, 0]], below: ["top", [0, y]], belowRight: ["top-left", [0, y]], belowLeft: ["top-right", [0, y]], above: ["bottom", [0, -y]] };
  return ["literal", sides.flatMap((s) => at[s])];
}
/** On any side but the one its storm's arrow leaves on. */
const beside = (box: number): ExpressionSpecification => {
  const but = (side: Side) => spots(SIDES.filter((s) => (side === "below" ? !s.startsWith(side) : s !== side)), box);
  return ["match", ["get", "arrow"], "right", but("right"), "left", but("left"), "below", but("below"), "above", but("above"), spots(SIDES, box)];
};

export const tvsKind = (k: string): ExpressionSpecification => ["==", ["get", "kind"], k];

/** The word, below the triangles: it gives way to other signs, a triangle never does. */
export const tvsWordLayer = (): LayerSpecification => ({
  id: "tvs-word",
  type: "symbol",
  source: TVS_SRC,
  filter: ["has", "word"],
  layout: {
    // Its own picture of the word: the basemap's letters may never come.
    "text-field": ["format", ["image", ["get", "word"]], {}],
    "text-size": WORD_SIZE,
    "text-variable-anchor-offset": ["case", ["get", "more"], beside(TVS_BOX.more), beside(TVS_BOX.one)],
    "text-padding": 0,
  },
});

/** The ring on the selected triangle, then the triangles: at every zoom, over each other rather than left out. */
export const tvsMarkLayers = (): LayerSpecification[] => [
  {
    id: "tvs-selected",
    type: "symbol",
    source: TVS_SRC,
    filter: tvsKind("none"),
    layout: { "icon-image": TVS_RING, "icon-offset": ["array", "number", 2, ["get", "off"]], "icon-allow-overlap": true, "icon-ignore-placement": true },
  },
  {
    id: TVS_LAYER,
    type: "symbol",
    source: TVS_SRC,
    layout: { "icon-image": ["get", "icon"], "icon-offset": ["array", "number", 2, ["get", "off"]], "icon-allow-overlap": true, "icon-padding": 0, "symbol-sort-key": ["get", "z"] },
  },
];
