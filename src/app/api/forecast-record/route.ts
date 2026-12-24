import { forecastRecordFeed } from "@/lib/feeds/forecast-record";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/forecast-record?lat&lon — how close the forecast was, near a place and in the country (record/). */
export const GET = feedRoute(forecastRecordFeed);
