import { recentWarningsFeed } from "@/lib/feeds/recent-warnings";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/recent-warnings?lat=&lon= — the storm warnings of the last 7 days at a place that are over. */
export const GET = feedRoute(recentWarningsFeed);
