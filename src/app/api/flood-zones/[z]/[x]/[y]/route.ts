import { MASK_ZOOM } from "@/lib/flood-zones/mask";
import { femaMaps } from "@/lib/flood-zones/mask-pack";
import { askingForFloodZones, floodZones, savedFloodZones } from "@/lib/server/flood-zones";
import { tooMany } from "@/lib/server/guard";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";
import { badRequest, errorResponse } from "@/lib/server/respond";

/**
 * GET /api/flood-zones/13/{x}/{y}: one square of FEMA's flood map (lib/flood-zones), the same for every look, zoom and
 * person. FEMA's server is slow and cuts off many requests, so a good answer is kept for 30 days, here and by
 * Cloudflare and the browser.
 *
 * It needs no account, so it's limited twice. Per IP: a big screen shows up to 20 squares at the widest zoom, so 120 a
 * minute is panning across a whole city. In all: a cap on the squares FEMA is really asked for.
 */
const PER_IP_PER_MINUTE = 120;
const ASKED_PER_MINUTE = 240;

export async function GET(req: Request, ctx: { params: Promise<{ z: string; x: string; y: string }> }) {
  const p = await ctx.params;
  const [z, x, y] = [p.z, p.x, p.y].map((v) => (/^\d{1,5}$/.test(v) ? Number(v) : -1)) as [number, number, number];
  if (z !== MASK_ZOOM || !femaMaps(x, y)) return badRequest("FEMA has no flood map there");
  const rl = await rateLimit(`flood-zones:${clientIp(req)}`, PER_IP_PER_MINUTE, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  try {
    let zones = savedFloodZones(x, y);
    if (!zones) {
      if (!askingForFloodZones(x, y)) {
        const all = await rateLimit("flood-zones-all:all", ASKED_PER_MINUTE, 60_000);
        if (!all.ok) return tooMany(all.retryAfterSec);
      }
      zones = await floodZones(x, y);
    }
    const seconds = Math.max(60, Math.floor(zones.keepMs / 1000));
    return new Response(zones.body as BodyInit, {
      headers: { "Content-Type": "application/octet-stream", "Cache-Control": `public, max-age=${seconds}, s-maxage=${seconds}`, "X-Content-Type-Options": "nosniff" },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
