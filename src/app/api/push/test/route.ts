import { readJson } from "@/lib/server/body";
import { tooMany } from "@/lib/server/guard";
import { noStore, notNow, phoneOf, switchedOff } from "@/lib/server/push/request";
import { sendingWatcher } from "@/lib/server/push/watch";
import { clientIp, memoryRateLimit } from "@/lib/server/rate-limit";

/**
 * POST /api/push/test `{ delay: 0 | 20 | 60 }`, with the phone's token: a message that says it is a test, to that phone
 * only, now, or in 20 seconds or a minute, when it has been put down. `{ sentAt }`, or 404 when this phone isn't registered.
 */
export async function POST(req: Request) {
  const watcher = sendingWatcher();
  if (!watcher) return switchedOff();
  const id = phoneOf(req);
  if (id instanceof Response) return id;
  if (!watcher.registrations.get(id)) return Response.json({ error: "This phone isn't registered" }, { status: 404, headers: noStore });
  const limit = memoryRateLimit(`push-test:${id}`, 5, 3_600_000);
  const all = memoryRateLimit(`push-tests:${clientIp(req)}`, 30, 3_600_000);
  if (!all.ok) return tooMany(all.retryAfterSec);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const delay = (body as { delay?: unknown } | null)?.delay;
  const { sentAt, outcome } = await watcher.test(id, delay === 60 || delay === 20 ? delay * 1000 : 0);
  return outcome && outcome !== "taken" ? notNow() : Response.json({ sentAt }, { headers: noStore });
}
