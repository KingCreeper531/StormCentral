import { clientIp, memoryRateLimit } from "@/lib/server/rate-limit";
import { nameSquare } from "@/lib/server/place-search";
import { badRequest } from "@/lib/server/respond";
import { placesUnavailable, tooMany } from "@/lib/server/place-errors";
import { SQUARES } from "@/lib/place-search/squares";

/** One is enough for an area; the same limit as the search's. */
const PER_IP_PER_MINUTE = 300;
/** The lists change once a year. */
const KEEP = "public, max-age=86400, s-maxage=604800";

/**
 * GET /api/places/names?square=180525 → NameSquare: the outlines of the towns and lakes in a half-degree square (about
 * 30 by 35 miles). The browser finds the name of a position with it, and the position stays there.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("square") ?? "";
  const square = Number(raw);
  if (!/^\d{1,6}$/.test(raw) || square >= SQUARES) return badRequest("square must be the number of a half-degree square");
  const limit = memoryRateLimit(`place-names:${clientIp(req)}`, PER_IP_PER_MINUTE, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  try {
    return Response.json(await nameSquare(square), { headers: { "Cache-Control": KEEP } });
  } catch (err) {
    return placesUnavailable(err);
  }
}
