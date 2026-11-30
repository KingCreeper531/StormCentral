import { stormHistoryFeed } from "@/lib/feeds/storm-history";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/storm-history?lat=&lon=&date=YYYY-MM-DD — hail estimates, storm reports and warnings for one place on one storm day. */
export const GET = feedRoute(stormHistoryFeed);
