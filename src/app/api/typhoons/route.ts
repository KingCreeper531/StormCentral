import { typhoonsFeed } from "@/lib/feeds/typhoons";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/typhoons — the storms the National Weather Service in Guam is writing about. */
export const GET = feedRoute(typhoonsFeed);
