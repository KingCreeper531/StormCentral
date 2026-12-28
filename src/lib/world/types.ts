/**
 * Official warnings of countries other than the US and Canada (docs/WORLD-WARNINGS.md). They never become a `WeatherAlert`:
 * whatever ranks, colors, counts or notifies those goes by the weather service's names and order, which mean nothing
 * elsewhere. A type of its own keeps them out of all that by itself.
 */
import type { PolygonalGeometry } from "../geo";

/** What it warns of, from the issuer's codes. "other": none of these, or not known; then the issuer's own name for it stands alone. */
export const DANGERS = [
  "wind", "thunderstorm", "tornado", "hail", "rain", "flood", "flash-flood", "coast", "waves", "snow", "ice", "avalanche", "cold", "heat",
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
  /** `<source>:<CAP identifier>`, and with more than one danger in a message the place of its <info> after it. */
  id: string;
  /** The entry it came through (./sources). */
  source: string;
  /** ISO 3166-1, two letters: whose warning it is, not who passed it on. */
  country: string;
  /** Who issued it, by its own name (senderName). */
  issuer: string;
  danger: Danger;
  /** Null when the issuer gives none that we know: then no color of ours takes its place. */
  level: Level | null;
  severity: Severity;
  urgency: Urgency;
  certainty: Certainty;
  asks: ResponseType[];
  /** ISO, all of them. `begins`: when that is said. */
  sent: string;
  begins: string | null;
  /** Null when it has no end: it's out for as long as the issuer's list names it, and is said to have none. */
  ends: string | null;
  /** The issuer's names for where. */
  where: string[];
  area: Area | null;
  /** The languages the issuer's own words are in (BCP 47), its first one first. The words come when the warning is opened. */
  langs: string[];
  /** The warning, or the issuer's page of warnings, there. */
  url: string | null;
}

/**
 * Where it holds, and who drew that. "drawn": the issuer sent this very shape. "regions": it only named regions, and
 * these are their official outlines. Which it is, is said in the open warning. Nothing else is ever drawn.
 */
export interface Area {
  by: "drawn" | "regions";
  geometry: PolygonalGeometry;
  /** Regions it names whose outline we don't have: it holds in more places than the shape shows. */
  lacking?: number;
}

/** The issuer's own words in one language, as plain text: never as HTML, never translated here. */
export interface IssuerWords {
  lang: string;
  event: string;
  headline: string | null;
  description: string;
  instruction: string | null;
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
}
