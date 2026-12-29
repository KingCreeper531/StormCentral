import { CUT, isOwnSource, OWN_MAXZOOM, OWN_MINZOOM, PAST, readStamp } from "@/lib/radar/own/tiles";
import { canHave, isOn, ownTile } from "@/lib/server/own-radar/service";

/** One see-through pixel, for the tiles with nothing on them. */
const EMPTY = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

/** The Android and desktop apps ask from another address. */
const ANYONE = { "Access-Control-Allow-Origin": "*" };
const none = (status: number, more = {}) => new Response(null, { status, headers: { ...ANYONE, "Cache-Control": "no-store", ...more } });

/**
 * GET /api/radar/own/opera/20261228T1940/6/32/22.png — a map tile of the radar our server makes of another country's data
 * (lib/radar/own/) at that time.
 * An address always has the same picture, so Cloudflare may keep it; browsers let go of it after the longest loop.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ src: string; time: string; z: string; x: string; y: string }> }) {
  const p = await ctx.params;
  const time = readStamp(p.time);
  const row = /^(\d{1,3})\.png$/.exec(p.y);
  // Europe's without Italy, beside Italy's own.
  const cut = p.src === CUT;
  const src = cut ? "opera" : p.src === PAST ? "italy" : p.src;
  if (!isOwnSource(src) || time === null || !row || !/^\d$/.test(p.z) || !/^\d{1,3}$/.test(p.x)) return none(404);
  const [z, x, y] = [Number(p.z), Number(p.x), Number(row[1])];
  if (z < OWN_MINZOOM || z > OWN_MAXZOOM || x >= 2 ** z || y >= 2 ** z || !isOn(src) || (cut && !isOn("italy")) || !canHave(src, time)) return none(404);
  try {
    const png = await ownTile(src, time, z, x, y, cut ? "rest" : p.src === PAST ? null : undefined);
    return new Response(png ? new Uint8Array(png) : EMPTY, { headers: { ...ANYONE, "Content-Type": "image/png", "Cache-Control": "public, max-age=18000, s-maxage=86400, immutable" } });
  } catch (err) {
    console.error("[api]", err instanceof Error ? err.message : err);
    return none(503, { "Retry-After": "10" });
  }
}
