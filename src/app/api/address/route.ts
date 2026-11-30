import { addressFeed } from "@/lib/feeds/address";
import { feedRoute } from "@/lib/server/feed-route";

/** GET /api/address?q= — a U.S. street address's coordinates (U.S. Census Bureau geocoder). */
export const GET = feedRoute(addressFeed);
