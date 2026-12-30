/**
 * The addresses of the radar pictures our own server makes from other countries' data, and which of them there are. For
 * both sides. A new country is an entry in OWN_SOURCES here, one in intl.ts (its name and where it sees), its credit in credits.ts, and one on the
 * server (server/own-radar/service.ts: where its files are and how they're read). Its own terms and its map projection
 * have a file each beside this one (europe.ts, brazil.ts, italy.ts, singapore.ts).
 */

import { IT_BOX } from "./italy";

/** The pages inside the Android and desktop apps ask the website, as for the living map (living/now.ts). */
const FROM = process.env.NEXT_PUBLIC_LIVING_FROM ?? "";

export const OWN_SOURCES = ["opera", "brazil", "italy", "singapore"] as const;
export type OwnSourceId = (typeof OWN_SOURCES)[number];
export const isOwnSource = (v: unknown): v is OwnSourceId => (OWN_SOURCES as readonly unknown[]).includes(v);

/**
 * The box a source's tiles cover, [w, s, e, n]: wider than its picture, for the land around that no radar of it sees. Without
 * stripes it would look dry beside striped neighbors (Russia, Egypt, Argentina). No other radar of ours is in it.
 */
export const OWN_BOXES: Record<OwnSourceId, [number, number, number, number]> = { opera: [-35, 25, 62, 76], brazil: [-83, -56, -30, 13], italy: IT_BOX, singapore: [95, -8, 113, 9] };

/** Europe's picture without Italy (italy.ts), in addresses. */
export const CUT = "opera.it";
/** Italy's with what it sees beyond the line. Nobody draws it: a place's words are read from it. */
export const PAST = "italy.all";

export const OWN_TILE = 512;
/** From here on a kilometer is more than two pixels: nearer, the map enlarges these. */
export const OWN_MAXZOOM = 7;
export const OWN_MINZOOM = 1;
/** Pictures are at most this often. */
export const STEP_MS = 5 * 60_000;
/** The longest loop there is (intlMinutes in intl.ts). */
export const BACK_MS = 250 * 60_000;

/** `20261228T1945`, as in OPERA's own names. */
export const stampOf = (time: number) => new Date(time).toISOString().slice(0, 16).replace(/[-:]/g, "");
/** The time of a stamp, or null when it isn't one of a picture. */
export function readStamp(stamp: string): number | null {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)$/.exec(stamp);
  if (!m) return null;
  const time = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  return time % STEP_MS === 0 && stampOf(time) === stamp ? time : null;
}

export const ownTileUrl = (src: OwnSourceId | typeof CUT | typeof PAST) => (iso: string) => `${FROM}/api/radar/own/${src}/${stampOf(Date.parse(iso))}/{z}/{x}/{y}.png`;
/** Where the pages inside the apps get the list of times; null on the website, whose server makes it. */
export const ownTimesUrl = (src: string, minutes: number) => (FROM ? `${FROM}/api/radar/intl?src=${src}&minutes=${minutes}` : null);

/** Whether an address is of one of these pictures: what's half see-through in them is no echo but the stripes where no radar looks. */
export const isOwnPicture = (url: string) => url.includes("/api/radar/own/");
/** Echoes are solid. Anything a picture shows more see-through than this is a stripe. */
export const SOLID = 200;
/** So see-through is what's dry, but seen from far away only. */
export const FAR = 1;
/** And this, just as invisible, what another source draws: whoever reads the picture mustn't take it for dry. */
export const ELSEWHERE = 2;
