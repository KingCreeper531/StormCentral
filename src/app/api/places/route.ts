import { memoryRateLimit, clientIp } from "@/lib/server/rate-limit";
import { findPlaces } from "@/lib/server/place-search";
import { badRequest, errorResponse, jsonResponse } from "@/lib/server/respond";

/** A fast typist asks a few times a second. */
const PER_IP_PER_MINUTE = 300;
const DAY = 86_400;

/**
 * GET /api/places?q=&near=35,-97.5 → { places }: towns, ZIP codes, counties, airports, lakes and parks by name, from our
 * own list. `near` is only the half degree somebody is looking at (searchPlaces rounds it), and rounded again here.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const q = (params.get("q") ?? "").trim();
  if (q.length < 2 || q.length > 100) return badRequest("q must have 2 to 100 characters");
  const limit = memoryRateLimit(`places:${clientIp(req)}`, PER_IP_PER_MINUTE, 60_000);
  if (!limit.ok) return Response.json({ error: "Too many searches. Try again in a moment." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSec), "Cache-Control": "no-store" } });
  const [lat = NaN, lon = NaN] = (params.get("near") ?? "").split(",").map((v) => (v.trim() ? Math.round(Number(v) * 2) / 2 : NaN));
  const near = Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  try {
    return jsonResponse({ places: await findPlaces(q, near) }, DAY);
  } catch (err) {
    return errorResponse(err);
  }
}
