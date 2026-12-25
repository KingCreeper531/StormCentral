import { outlookRecordFeed } from "@/lib/feeds/outlook-record";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/outlook-record — how the automatic storm outlook did so far (outlook/RECORD.md). */
export const GET = feedRoute(outlookRecordFeed);
