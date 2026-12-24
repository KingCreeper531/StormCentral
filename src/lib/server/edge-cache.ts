/**
 * What Cloudflare and browsers may do with an answer once its lifetime is over.
 *
 * Every feed says how long it may be kept (`s-maxage`, respond.ts). When that time is up, Cloudflare makes the next
 * visitor wait while it asks this server again. For the feeds below it hands that visitor the copy it has and
 * fetches the new one meanwhile. Only this list decides that: a feed that isn't here, a new one too, is never shown
 * past its lifetime.
 *
 * Before adding one, add up both ages: this server's own copy (feeds/cache.ts) and Cloudflare's. A browser may
 * reuse one of these until it is a minute and two lifetimes old (`browserMayShowOld`), so one more lifetime here
 * (space weather) makes nothing older than it could be.
 *
 * Left out on purpose:
 *  - anything someone in danger could act on: alerts, hazards, storm cells and arrival times, lightning, storm
 *    reports, outlooks, tropical storms, floods and rivers, wildfires, buoys, aviation weather, radar scans and
 *    products, map layers, forecasters' notes;
 *  - what is live right now: chasers' streams, the drawings on a live stream, satellites overhead;
 *  - what people post and can take back: pictures, the scorecard;
 *  - what two people seldom ask for: a street address, one place's storm history.
 */
const MAY_BE_SHOWN_OLD: Readonly<Record<string, number>> = {
  // Headlines, each with its own time. Warnings don't come from here.
  "/api/news": 30 * 60,
  // The Kp index: one value for every three hours.
  "/api/space-weather": 15 * 60,
  // The list of cameras. Their pictures come from their own sites, never older than those have them.
  "/api/webcams": 30 * 60,
  // A place's normals and records by day of the year. This server keeps them for a week as well.
  "/api/climate": 7 * 86_400,
};

/** What may be kept this long (seconds) no longer changes: the past, an address, a text already sent out. */
const SETTLED_SEC = 3_600;

/**
 * Whether a browser may show its copy past its lifetime while it asks again: the feeds above, and what is settled.
 * A page that polls gets the answer to its last question that way, not to this one: storm cells and lightning would
 * reach the map one refresh late, and so would warnings where the browser can't read the NWS itself and asks here
 * (feeds/browser.ts).
 */
export const browserMayShowOld = (path: string, maxAgeSec: number) => path in MAY_BE_SHOWN_OLD || maxAgeSec >= SETTLED_SEC;

/** Only Cloudflare reads this header, instead of Cache-Control, and it doesn't pass it on. */
export const EDGE_HEADER = "Cloudflare-CDN-Cache-Control";

/**
 * The header that lets Cloudflare hand out a feed past its lifetime, or none. It leaves out `s-maxage`, which would
 * switch that off. When this server doesn't answer, the old copy stands in for just as long.
 */
export function edgeHeaders(path: string, maxAgeSec: number): Record<string, string> {
  const old = MAY_BE_SHOWN_OLD[path];
  return old ? { [EDGE_HEADER]: `public, max-age=${maxAgeSec}, stale-while-revalidate=${old}, stale-if-error=${old}` } : {};
}
