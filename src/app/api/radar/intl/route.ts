import { type IntlTimesResponse, intlTimesFeed } from "@/lib/feeds/radar";
import { europeTimes } from "@/lib/server/europe-radar";
import { feedRoute } from "@/lib/server/feed-route";
import { errorResponse, jsonResponse } from "@/lib/server/respond";

const others = feedRoute(intlTimesFeed);
/** The Android and desktop apps ask from another address. */
const ANYONE = { "Access-Control-Allow-Origin": "*" };

/** GET /api/radar/intl?src=eccc&minutes=120 — another country's radar times (see lib/radar/intl). Europe's come from this server's own list. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  if (params.get("src") !== "opera") return others(req);
  try {
    const minutes = Math.min(250, Math.max(10, Number(params.get("minutes")) || 120));
    const times = (await europeTimes(minutes)).map((t) => new Date(t).toISOString().replace(".000Z", "Z"));
    return jsonResponse({ src: "opera", times } satisfies IntlTimesResponse, 30, { headers: ANYONE });
  } catch (err) {
    return errorResponse(err);
  }
}
