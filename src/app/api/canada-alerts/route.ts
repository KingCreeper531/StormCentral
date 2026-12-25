import { canadaAlertsFeed } from "@/lib/feeds/canada-alerts";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/canada-alerts?lat=&lon=&lang=en|fr — Environment Canada's alerts at a place, for notifications. */
export const GET = feedRoute(canadaAlertsFeed);
