import { pushKeys, pushWeb } from "@/lib/server/push/keys";
import { noStore, switchedOff } from "@/lib/server/push/request";
import { sendingWatcher } from "@/lib/server/push/watch";

/**
 * GET /api/push/key: the public key an app asks its push service for an address with. 404 `{ off }` where nothing is
 * sent. `?for=browser`: for a browser, which is only served when that is switched on (lib/server/push/keys.ts).
 */
export function GET(req: Request) {
  const browser = new URL(req.url).searchParams.get("for") === "browser";
  return sendingWatcher() && (!browser || pushWeb()) ? Response.json({ key: pushKeys()!.publicKey.toString("base64url") }, { headers: noStore }) : switchedOff();
}
