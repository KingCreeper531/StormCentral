import { clientIp, memoryRateLimit } from "@/lib/server/rate-limit";
import { placesNamed } from "@/lib/server/place-search";
import { badRequest } from "@/lib/server/respond";
import { placesUnavailable, tooMany } from "@/lib/server/place-errors";
import { MOST_NAMES, WIDEST } from "@/lib/warned-towns";

const PER_IP_PER_MINUTE = 120;
/** The list changes once a year, a warning's names never. */
const KEEP = "public, max-age=86400, s-maxage=604800";

/**
 * GET /api/places/named?box=west,south,east,north&names=Moore|Norman → NamedAnswer: the towns by those names in the box,
 * for the towns an open warning lists. What is asked comes from the warning alone, nothing from who asks.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const box = (params.get("box") ?? "").split(",").map((v) => (v.trim() ? Number(v) : NaN));
  const [west = NaN, south = NaN, east = NaN, north = NaN] = box;
  if (box.length !== 4 || !(west >= -180 && east <= 180 && south >= -90 && north <= 90 && west <= east && south <= north && east - west <= WIDEST && north - south <= WIDEST)) return badRequest(`box must be west,south,east,north, at most ${WIDEST} degrees each way`);
  const names = (params.get("names") ?? "").split("|").filter(Boolean);
  if (!names.length || names.length > MOST_NAMES || names.some((n) => n.length > 40)) return badRequest(`names must be 1 to ${MOST_NAMES} names of up to 40 characters`);
  const limit = memoryRateLimit(`places-named:${clientIp(req)}`, PER_IP_PER_MINUTE, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  try {
    return Response.json(await placesNamed(names, [west, south, east, north]), { headers: { "Cache-Control": KEEP } });
  } catch (err) {
    return placesUnavailable(err);
  }
}
