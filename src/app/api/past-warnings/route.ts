import { pastWarningsFeed } from "@/lib/feeds/past-warnings";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/past-warnings?lat=&lon= — the days since 2008 with a storm warning that covered the place. */
export const GET = feedRoute(pastWarningsFeed);
