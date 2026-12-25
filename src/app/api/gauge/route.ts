import { gaugePostFeed } from "@/lib/feeds/gauge-post";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/gauge — one river gauge for its post (lib/gauge-post); "not found" while that's switched off. */
export const GET = feedRoute(gaugePostFeed);
