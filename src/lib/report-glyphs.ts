/** The drawing for each kind of report. By themselves: Daily's reports need no more of the map's. */
import type { Category } from "./community";
import type { StormReportKind } from "./feeds/storm-reports";
import type { GlyphId } from "./map-glyphs";

/** Only an official report of a tornado (landspout, waterspout) gets the tornado sign. */
export const REPORT_GLYPH: Record<StormReportKind, GlyphId> = {
  tornado: "tornado",
  funnel: "funnel",
  hail: "hail",
  wind: "wind",
  "wind-damage": "wind",
  flood: "flood",
  rain: "rain",
  snow: "snow",
  other: "other",
};

/** Spotter posts. "Tornado / funnel" is one choice there and nobody has confirmed it, so it's an eye: somebody is watching something. */
export const POST_GLYPH: Record<Category, GlyphId> = {
  observation: "note",
  rain: "rain",
  snow: "snow",
  hail: "hail",
  wind: "wind",
  tornado: "eye",
  flooding: "flood",
  lightning: "bolt",
  fog: "fog",
  sky: "camera",
};
