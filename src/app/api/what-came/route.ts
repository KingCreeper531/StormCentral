import { whatCameFeed } from "@/lib/feeds/what-came";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/what-came?wfo=&year=&kind=&number= — what was reported inside a storm warning that's over (lib/what-came.ts). */
export const GET = feedRoute(whatCameFeed);
