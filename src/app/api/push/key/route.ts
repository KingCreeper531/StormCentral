import { pushKeys } from "@/lib/server/push/keys";
import { noStore, switchedOff } from "@/lib/server/push/request";
import { sendingWatcher } from "@/lib/server/push/watch";

/** GET /api/push/key: the public key an app asks its push service for an address with. 404 `{ off }` where nothing is sent. */
export function GET() {
  return sendingWatcher() ? Response.json({ key: pushKeys()!.publicKey.toString("base64url") }, { headers: noStore }) : switchedOff();
}
