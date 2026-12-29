import { type IntlTimesResponse, intlTimesFeed } from "@/lib/feeds/radar";
import { isOwnSource } from "@/lib/radar/own/tiles";
import { feedRoute } from "@/lib/server/feed-route";
import { radarsOn, radarTimes, Resting } from "@/lib/server/own-radar/from";
import { errorResponse, jsonResponse } from "@/lib/server/respond";

const others = feedRoute(intlTimesFeed);
/** The Android and desktop apps ask from another address. */
const ANYONE = { "Access-Control-Allow-Origin": "*" };

/** GET /api/radar/intl?src=eccc&minutes=120 — another country's radar times (see lib/radar/intl). Those whose pictures this server makes (lib/radar/own/) come from its own list. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const src = params.get("src");
  // Which of them this server makes at all (lib/radar/own/on.ts).
  if (src === "on") {
    try {
      return jsonResponse({ on: await radarsOn() }, 60, { headers: ANYONE });
    } catch (err) {
      if (err instanceof Resting) return jsonResponse({ resting: true }, 60, { headers: ANYONE });
      return errorResponse(err);
    }
  }
  if (!isOwnSource(src)) return others(req);
  try {
    const minutes = Math.min(250, Math.max(10, Number(params.get("minutes")) || 120));
    const times = (await radarTimes(src, minutes)).map((t) => new Date(t).toISOString().replace(".000Z", "Z"));
    return jsonResponse({ src, times } satisfies IntlTimesResponse, 30, { headers: ANYONE });
  } catch (err) {
    return errorResponse(err);
  }
}
