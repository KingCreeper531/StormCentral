import { surgeFeed } from "@/lib/feeds/surge";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/surge: the storms with a surge map of the National Hurricane Center's right now. */
export const GET = feedRoute(surgeFeed);
