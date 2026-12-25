import { nextHourList } from "@/lib/server/next-hour";
import { cachedJsonResponse } from "@/lib/server/respond";

/** GET /api/next-hour — the newest chance of rain and storms within the hour (lib/next-hour), or 404 where there is none. */
export function GET(req: Request) {
  const list = nextHourList();
  if (!list) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return cachedJsonResponse(req, list, 15);
}
