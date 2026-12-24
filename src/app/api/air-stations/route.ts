import { airStationsFeed } from "@/lib/feeds/air-stations";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/air-stations — what the air quality stations near a place measure, from EPA AirNow (see lib/feeds/air-stations). */
export const GET = feedRoute(airStationsFeed);
