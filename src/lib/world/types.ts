/**
 * Official warnings of countries other than the US and Canada (docs/WORLD-WARNINGS.md). They never become a `WeatherAlert`:
 * whatever ranks, colors, counts or notifies those goes by the weather service's names and order, which mean nothing
 * elsewhere. A type of its own keeps them out of all that by itself.
 */
import type { PolygonalGeometry } from "../geo";

/** What it warns of, from the issuer's codes. "other": none of these, or not known; then the issuer's own name for it stands alone. */
export const DANGERS = [
  "wind", "thunderstorm", "tornado", "hail", "rain", "flood", "flash-flood", "rain-flood", "coast", "storm-surge", "waves", "snow", "snow-ice", "ice", "ship-ice", "avalanche", "cold", "heat",
  "fog", "dust", "fire", "cyclone", "tsunami", "landslide", "drought", "air", "other",
] as const;
export type Danger = (typeof DANGERS)[number];

/** CAP's own codes, as the issuer sent them. "Unknown" also for one that isn't there. */
export type Severity = "Extreme" | "Severe" | "Moderate" | "Minor" | "Unknown";
export type Urgency = "Immediate" | "Expected" | "Future" | "Past" | "Unknown";
export type Certainty = "Observed" | "Likely" | "Possible" | "Unlikely" | "Unknown";
export type ResponseType = "Shelter" | "Evacuate" | "Prepare" | "Execute" | "Avoid" | "Monitor" | "Assess" | "AllClear";

/** The country's own level, in its color and word. Never compared with another country's, nor with the NWS's. */
export interface Level {
  /** Our word for its word ("Orange"): a key for `t`. */
  word: string;
  /** "#rrggbb", the issuer's. */
  color: string;
  /** Its place in that country's own order, 1 the lowest: only for sorting its own warnings. */
  step: number;
}

export interface WorldWarning {
  /** `<source>:<CAP identifier>`, and with more than one danger in a message the place of it after a "#". */
  id: string;
  /** The entry it came through (./sources), which has the issuer's name too: the message's own is often a forecaster's private one. */
  source: string;
  danger: Danger;
  /** Null when the issuer gives none that we know: then no color of ours takes its place. */
  level: Level | null;
  /** It stands first on a place's page (`leadsFrom` in ./sources). */
  leads?: true;
  severity: Severity;
  urgency: Urgency;
  certainty: Certainty;
  asks: ResponseType[];
  /** ISO, all of them. `begins`: when that is said. */
  sent: string;
  begins: string | null;
  /** Null when it gives no end, or one that can't be right (`endUnclear`): neither is made up. */
  ends: string | null;
  /** The end it gives lies before it was sent or begins: a mistake there, seen in Guyana's and Mexico's. */
  endUnclear?: true;
  /** A message marked as a test withdrew it, as Botswana's of Dec 28, 2026: nobody can tell from here whether it still holds. */
  maybeWithdrawn?: true;
  /** Only above this height, in meters. */
  above?: number;
  /** The issuer's names for where. */
  where: string[];
  area: Area | null;
  /** It has no shape, and all its numbers are the sea's: nobody on land misses it. */
  atSea?: true;
  /** What the issuer calls it, by language (BCP 47), its first language first. The rest of its words come when it's opened. */
  names: Record<string, string>;
  /** The issuer's page about it. */
  url: string | null;
}

/**
 * Where it holds, and who drew that. "drawn": the issuer sent this very shape. "regions": it only named regions, and
 * these are their official outlines. Which it is, is said in the open warning. Nothing else is ever drawn.
 */
export interface Area {
  by: "drawn" | "regions";
  geometry: PolygonalGeometry;
  /** It names more places than the shape shows. */
  lacking?: true;
}

/** The issuer's own words in one language, as plain text: never as HTML, never translated here. */
export interface IssuerWords {
  lang: string;
  event: string;
  headline: string | null;
  description: string;
  instruction: string | null;
  /** In this language it has only the names: what it says of the warning is in its first one. */
  partial?: true;
}

/** What we last got of a country's warnings. Times in epoch ms, by the right time (feeds/true-time). */
export interface CountryRead {
  /** When we last had its whole list. 0: never since the server started. */
  readAt: number;
  /** When the issuer (or who passes it on) put that list together, if it says. */
  madeAt: number | null;
  /** Of the messages in it: how many can't be read, */
  unread: number;
  /** and how many hold somewhere we can't draw, whole or in part. */
  undrawn: number;
  /** When its newest message was sent, whatever became of it. Null with none at all. */
  newestAt: number | null;
}
