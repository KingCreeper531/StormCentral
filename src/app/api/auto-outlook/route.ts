import { autoOutlookFeed } from "@/lib/feeds/auto-outlook";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/auto-outlook — our own automatic, unofficial storm outlook (see lib/feeds/auto-outlook). */
export const GET = feedRoute(autoOutlookFeed);
