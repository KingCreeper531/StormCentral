import { ownMapScores } from "@/lib/server/joined";
import { cachedJsonResponse } from "@/lib/server/respond";

/** There's a new row about once an hour. */
const KEPT_SEC = 300;

/** GET /api/radar/joined/scores — how our own radar map does against the stations, hour by hour (lib/radar/own-map-scores), or 404. */
export async function GET(req: Request) {
  const scores = await ownMapScores();
  if (!scores) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return cachedJsonResponse(req, scores, KEPT_SEC);
}
