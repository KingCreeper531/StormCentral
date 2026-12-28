import { waterAlertsFeed } from "@/lib/feeds/water-alerts";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/water-alerts — what is out for the water beside a place on land (see lib/feeds/water-alerts). */
export const GET = feedRoute(waterAlertsFeed);
