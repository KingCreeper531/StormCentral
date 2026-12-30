/** What `/api/world-warnings` answers: between our server and the pages. */
import type { CountryTells } from "./tells";
import type { IssuerWords, WorldWarning } from "./types";

/** One source, with all a page says of it. */
export interface WorldSourceNow {
  id: string;
  countries: readonly string[];
  zone: string;
  issuer: string;
  page: string;
  credit: string;
  notice?: { lang: string; beside: string; lists: string };
  license: { name: string; url: string | null };
  leavesOut?: string;
  /** The names it gives are the titles; none of ours goes over them. */
  ownTitle?: true;
  tells: CountryTells;
  /** How many are in effect or announced. */
  count: number;
  /** The places of those the map can't draw. */
  undrawn: string[];
}
export interface WorldMapNow {
  /** This copy of the app gets none: no country is "in", and none is said to be out. */
  off?: true;
  /** Countries whose list is read, and not shown before a warning of theirs could be compared. */
  waiting: string[];
  sources: (WorldSourceNow & { box: readonly [number, number, number, number] | null; pack: string | null; warnings: WorldWarning[] })[];
}
export interface WorldPlaceNow {
  /** As for the map. */
  off?: true;
  /**
   * Whose it is, as far as our outlines tell. "ours": we get the warnings of its country, or of each it can be in.
   * "unsure": it lies at a border, or is an island or water we can't place, and of one of them we have none. "without": of none.
   */
  home: "ours" | "unsure" | "without";
  /** With "ours", when it can only be one. */
  country: string | null;
  /** By our outlines it lies on no land, and only warnings for the sea have no place on the map (`sea` in ./tells): these come first. */
  offLand?: true;
  /** The sources of all countries within reach, the place's own first, and whoever has a warning there. */
  sources: WorldSourceNow[];
  /** Some country in reach, other than the US and Canada, is none of ours. */
  without: boolean;
  /** Those that hold the place, or (`near`) begin within ten kilometers of it, or (`somewhere`) hold in parts of its country that only their text names. */
  warnings: (WorldWarning & { near?: true; somewhere?: true })[];
  /** Nothing holds it, and every country in reach can say so. */
  empty: boolean;
}
export type WorldWordsNow = { words: IssuerWords[] };
