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
  /** The country it's in: known here, or null at sea. Pages never write a country's name by it. */
  country: string | null;
  /** The sources of all countries within reach, the place's own first. Without any, we don't have its warnings. */
  sources: WorldSourceNow[];
  /** Some country in reach, other than the US and Canada, is none of ours. */
  without: boolean;
  /** Those that hold the place, or (`near`) begin within ten kilometers of it. */
  warnings: (WorldWarning & { near?: true })[];
  /** Nothing holds it, and every country in reach can say so. */
  empty: boolean;
}
export type WorldWordsNow = { words: IssuerWords[] };
