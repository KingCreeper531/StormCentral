import { parseLatLon } from "@/lib/feeds/upstream";
import { badRequest, bytesForGood, errorResponse, packedJsonResponse } from "@/lib/server/respond";
import { mapNow, placeNow } from "@/lib/server/world/answer";
import { knownOf, packOf } from "@/lib/server/world/keep";
import type { WorldWordsNow } from "@/lib/world/answers";
import { onItsWay } from "@/lib/world/tells";

/** While first answers are on their way it's asked for again in a moment, and must not be the same one then. */
const goodFor = (now: { sources: readonly { tells: { is: string; looking?: true } }[] }) => (now.sources.some((s) => onItsWay(s.tells)) ? 5 : 30);
const gone = () => Response.json({ error: "Not here any more" }, { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/world-warnings: the official warnings of countries other than the US and Canada (docs/WORLD-WARNINGS.md).
 * Alone, all there are and how fresh each country's are; `?lat=&lon=`, what holds at a place and what can be said of it;
 * `?words=<id>`, the issuer's own text; `?pack=<id>`, the shapes, in the map's packs. Never in /api/hazards or
 * /api/alerts, by which notifications go.
 */
export async function GET(req: Request): Promise<Response> {
  const res = await answer(req);
  // The apps without a server of their own ask from another address. There's nothing of anybody's in it.
  res.headers.set("Access-Control-Allow-Origin", "*");
  return res;
}

async function answer(req: Request): Promise<Response> {
  const params = new URL(req.url).searchParams;
  try {
    const [pack, words] = [params.get("pack"), params.get("words")];
    if (pack !== null) {
      const bytes = packOf(pack);
      return bytes ? await bytesForGood(req, bytes) : gone();
    }
    if (words !== null) {
      const got = knownOf(words.split(":", 1)[0]!)?.words.get(words);
      return got ? await packedJsonResponse(req, { words: got } satisfies WorldWordsNow, 300) : gone();
    }
    if (params.has("lat") || params.has("lon")) {
      const p = parseLatLon(params);
      if (!p) return badRequest("lat/lon required");
      const place = await placeNow(p, req.signal);
      return await packedJsonResponse(req, place, goodFor(place));
    }
    const map = await mapNow();
    return await packedJsonResponse(req, map, goodFor(map));
  } catch (err) {
    // Nobody is there to read it any more: no failure of ours.
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return errorResponse(err);
  }
}
