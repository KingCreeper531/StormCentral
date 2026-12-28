/** The addresses of Europe's radar pictures on our server, and which of them there are. For both sides. */

/** The pages inside the Android and desktop apps ask the website, as for the living map (living/now.ts). */
const FROM = process.env.NEXT_PUBLIC_LIVING_FROM ?? "";

export const EU_TILE = 512;
/** From here on a kilometer is more than two pixels: nearer, the map enlarges these. */
export const EU_MAXZOOM = 7;
export const EU_MINZOOM = 1;
/** OPERA makes a picture every 5 minutes. */
export const EU_STEP_MS = 5 * 60_000;
/** A loop takes every other one, and the newest: half as much to load for whoever looks, and for our server. */
export const EU_LOOP_MS = 10 * 60_000;
/** The longest loop there is (intlMinutes in intl.ts). */
export const EU_BACK_MS = 250 * 60_000;

/** `20261228T1945`, as in OPERA's own names. */
export const europeStamp = (time: number) => new Date(time).toISOString().slice(0, 16).replace(/[-:]/g, "");
/** The time of a stamp, or null when it isn't one of a picture. */
export function readEuropeStamp(stamp: string): number | null {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)$/.exec(stamp);
  if (!m) return null;
  const time = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  return time % EU_STEP_MS === 0 && europeStamp(time) === stamp ? time : null;
}

export const europeTileUrl = (iso: string) => `${FROM}/api/radar/europe/${europeStamp(Date.parse(iso))}/{z}/{x}/{y}.png`;
/** Where the pages inside the apps get the list of times; null on the website, whose server makes it. */
export const europeTimesUrl = (minutes: number) => (FROM ? `${FROM}/api/radar/intl?src=opera&minutes=${minutes}` : null);

/** Whether an address is of one of these pictures: what's half see-through in them is no echo but the stripes where no radar looks. */
export const isEurope = (url: string) => url.includes("/api/radar/europe/");
/** Echoes are solid. Anything a picture shows more see-through than this is a stripe. */
export const EU_SOLID = 200;
/** So see-through is what's dry, but seen from far away only. */
export const EU_FAR = 1;
