import { EU_MAXZOOM, EU_MINZOOM, readEuropeStamp } from "@/lib/radar/europe/tiles";
import { europeHas, europeTile } from "@/lib/server/europe-radar";

/** One see-through pixel, for the tiles with nothing on them. */
const EMPTY = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

/** The Android and desktop apps ask from another address. */
const ANYONE = { "Access-Control-Allow-Origin": "*" };
const none = (status: number, more = {}) => new Response(null, { status, headers: { ...ANYONE, "Cache-Control": "no-store", ...more } });

/**
 * GET /api/radar/europe/20261228T1940/6/32/22.png — a map tile of Europe's radar (lib/radar/europe/grid.ts) at that time.
 * An address always has the same picture, so Cloudflare may keep it; browsers let go of it after the longest loop.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ time: string; z: string; x: string; y: string }> }) {
  const p = await ctx.params;
  const time = readEuropeStamp(p.time);
  const row = /^(\d{1,3})\.png$/.exec(p.y);
  if (time === null || !row || !/^\d$/.test(p.z) || !/^\d{1,3}$/.test(p.x)) return none(404);
  const [z, x, y] = [Number(p.z), Number(p.x), Number(row[1])];
  if (z < EU_MINZOOM || z > EU_MAXZOOM || x >= 2 ** z || y >= 2 ** z || process.env.VERCEL || !europeHas(time)) return none(404);
  try {
    const png = await europeTile(time, z, x, y);
    return new Response(png ? new Uint8Array(png) : EMPTY, { headers: { ...ANYONE, "Content-Type": "image/png", "Cache-Control": "public, max-age=18000, s-maxage=86400, immutable" } });
  } catch (err) {
    console.error("[api]", err instanceof Error ? err.message : err);
    return none(503, { "Retry-After": "10" });
  }
}
