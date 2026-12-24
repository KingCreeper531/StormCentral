import { joinedList } from "@/lib/server/joined";
import { cachedJsonResponse } from "@/lib/server/respond";

/** The radar scans take a few minutes each; what this adds to their age is little. */
const KEPT_SEC = 15;

/** GET /api/radar/joined — the scans our own radar map is made of (lib/radar/joined.ts), or 404 where there is none. */
export function GET(req: Request) {
  const list = joinedList();
  if (!list) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return cachedJsonResponse(req, list, KEPT_SEC);
}
