import { canadaFrenchFeed } from "@/lib/feeds/canada-french";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/canada-french?id=&version= — one of the map's Canadian alerts in Environment Canada's own French. */
export const GET = feedRoute(canadaFrenchFeed);
