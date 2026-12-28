import { FORECAST_ID, goodTile, isCategory, picturesFor } from "@/lib/surge/model";
import { tooMany } from "@/lib/server/guard";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";
import { badRequest, errorResponse } from "@/lib/server/respond";
import { askingForSurge, savedSurge, surgeSource, surgeSquare } from "@/lib/server/surge";

/**
 * GET /api/surge/{now-<layer>.<time>…|category-<1 to 5>}/{z}/{x}/{y}: one square of a storm surge map (lib/surge), the same for
 * everybody. A forecast's address has its time in it, so a square never changes: a new forecast has new addresses.
 * Limited as the flood zones are: per IP, and in all for what NOAA is really asked for.
 */
const PER_IP_PER_MINUTE = 240;
const ASKED_PER_MINUTE = 300;
const DAY = 86_400;

export async function GET(req: Request, ctx: { params: Promise<{ what: string; z: string; x: string; y: string }> }) {
  const p = await ctx.params;
  const [z, x, y] = [p.z, p.x, p.y].map((v) => (/^\d{1,4}$/.test(v) ? Number(v) : -1)) as [number, number, number];
  const tile = { z, x, y };
  if (!goodTile(tile) || !(FORECAST_ID.test(p.what) || isCategory(p.what.replace(/^category-/, "")))) return badRequest("There is no such surge map");
  const rl = await rateLimit(`surge:${clientIp(req)}`, PER_IP_PER_MINUTE, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  try {
    const source = await surgeSource(p.what);
    if (!source) return Response.json({ error: "There is a newer surge forecast" }, { status: 410, headers: { "Cache-Control": "no-store" } });
    let body = savedSurge(source.id, tile);
    if (!body) {
      if (!askingForSurge(source.id, tile) && picturesFor(source, tile).length) {
        const all = await rateLimit("surge-all:all", ASKED_PER_MINUTE, 60_000);
        if (!all.ok) return tooMany(all.retryAfterSec);
      }
      body = await surgeSquare(source, tile);
    }
    const seconds = p.what.startsWith("now") ? 6 * 3600 : 30 * DAY;
    return new Response(body as BodyInit, {
      headers: { "Content-Type": "application/octet-stream", "Cache-Control": `public, max-age=${seconds}, s-maxage=${seconds}`, "X-Content-Type-Options": "nosniff" },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
