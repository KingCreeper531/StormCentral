import { waterTempsFeed } from "@/lib/feeds/water-temps";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/water-temps — measured water temperatures near a place (see lib/feeds/water-temps). */
export const GET = feedRoute(waterTempsFeed);
