import { livingNow } from "@/lib/server/living";
import { errorResponse, packedJsonResponse } from "@/lib/server/respond";

/** GET /api/living — what the ground is like now: the newest pictures of snow, rain and green, and the high rivers (lib/living/now.ts). */
export async function GET(req: Request) {
  try {
    const now = await livingNow();
    // One that lacks a part is asked for again soon: that may only have been late.
    const res = await packedJsonResponse(req, now, Object.values(now).includes(null) ? 20 : 5 * 60);
    // The Android app asks from an address of its own.
    res.headers.set("Access-Control-Allow-Origin", "*");
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
