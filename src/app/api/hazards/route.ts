import { hazardsFeed } from "@/lib/feeds/hazards";
import { feedRoute } from "@/lib/server/feed-route";
import { inPacks, packBody } from "@/lib/server/hazard-packs";
import { badRequest, bytesForGood, errorResponse, packedJsonResponse } from "@/lib/server/respond";

const whole = feedRoute(hazardsFeed);
const SOURCES = ["nws", "spc", "wpc", "eccc", "dwd"];

/**
 * GET /api/hazards: every active watch, warning, advisory and discussion polygon (see lib/feeds/hazards).
 * `&as=zones` lists the packs they're in, by zone where one is known (`&as=packs`, for older pages, with all outlines in full), `?pack=` gets one (lib/hazard-packs.ts), for browsers. Without it, or where no
 * server stays up to remember its packs (Vercel), the answer is the polygons themselves.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const id = params.get("pack");
  if (id !== null) {
    const bytes = packBody(id);
    return bytes ? bytesForGood(req, bytes) : Response.json({ error: "No such pack" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const as = params.get("as");
  if (as !== "packs" && as !== "zones") return whole(req);
  const sources = params.get("sources") ?? "";
  // Every byte sent from there counts: only the US map, and a browser loads the rest from its sources itself.
  if (process.env.VERCEL) return sources === "nws" ? whole(req) : Response.json({ error: "Not from here" }, { status: 404, headers: { "Cache-Control": "public, max-age=300, s-maxage=86400" } });
  if (!SOURCES.includes(sources)) return badRequest("one source at a time");
  try {
    const data = await hazardsFeed.load(params);
    return await packedJsonResponse(req, inPacks(sources, data, as === "zones"), (hazardsFeed.maxAge as (p: URLSearchParams, d: unknown) => number)(params, data));
  } catch (err) {
    return errorResponse(err);
  }
}
