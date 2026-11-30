import { newsFeed } from "@/lib/feeds/news";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/news — the newest weather stories (NOAA, NASA, Yale Climate Connections, Google News). */
export const GET = feedRoute(newsFeed);
