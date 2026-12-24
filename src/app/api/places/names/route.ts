import { nameSquare } from "@/lib/server/place-search";
import { badRequest, errorResponse } from "@/lib/server/respond";
import { SQUARES } from "@/lib/place-search/squares";

/** The lists change twice a year. */
const KEEP = "public, max-age=86400, s-maxage=604800";

/**
 * GET /api/places/names?square=180525 → NameSquare: the outlines of the towns and lakes in a half-degree square (about
 * 30 by 35 miles). The browser finds the name of a position with it, and the position stays there.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("square") ?? "";
  const square = Number(raw);
  if (!/^\d{1,6}$/.test(raw) || square >= SQUARES) return badRequest("square must be the number of a half-degree square");
  try {
    return Response.json(await nameSquare(square), { headers: { "Cache-Control": KEEP } });
  } catch (err) {
    return errorResponse(err);
  }
}
