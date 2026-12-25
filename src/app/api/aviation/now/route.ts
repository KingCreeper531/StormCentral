import { aviationNowFeed } from "@/lib/feeds/aviation";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/aviation/now?lat=46.8&lon=-92.1 — what falls at the airports around a place (see lib/aviation/now). */
export const GET = feedRoute(aviationNowFeed);
