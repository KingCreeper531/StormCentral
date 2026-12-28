import { type IntlTimesResponse, intlTimesFeed } from "@/lib/feeds/radar";
import { isOwnSource, OWN_SOURCES } from "@/lib/radar/own/tiles";
import { feedRoute } from "@/lib/server/feed-route";
import { isOn, ownTimes } from "@/lib/server/own-radar/service";
import { errorResponse, jsonResponse } from "@/lib/server/respond";

const others = feedRoute(intlTimesFeed);
/** The Android and desktop apps ask from another address. */
const ANYONE = { "Access-Control-Allow-Origin": "*" };

/** GET /api/radar/intl?src=eccc&minutes=120 — another country's radar times (see lib/radar/intl). Those whose pictures this server makes (lib/radar/own/) come from its own list. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const src = params.get("src");
  // Which of them this server makes at all (lib/radar/intl-load.ts).
  if (src === "on") return jsonResponse({ on: OWN_SOURCES.filter(isOn) }, 60, { headers: ANYONE });
  if (!isOwnSource(src)) return others(req);
  try {
    const minutes = Math.min(250, Math.max(10, Number(params.get("minutes")) || 120));
    const times = (await ownTimes(src, minutes)).map((t) => new Date(t).toISOString().replace(".000Z", "Z"));
    return jsonResponse({ src, times } satisfies IntlTimesResponse, 30, { headers: ANYONE });
  } catch (err) {
    return errorResponse(err);
  }
}
