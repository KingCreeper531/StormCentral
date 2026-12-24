import { readJson } from "@/lib/server/body";
import { noStore, notNow, phoneOf, readRegistration, switchedOff } from "@/lib/server/push/request";
import { ownServer, pushFolder, pushWeb } from "@/lib/server/push/keys";
import { dayOf, inBrowser, removeFile, removeFromDatabase } from "@/lib/server/push/registrations";
import { sendingWatcher } from "@/lib/server/push/watch";
import { tooMany } from "@/lib/server/guard";
import { clientIp, memoryRateLimit } from "@/lib/server/rate-limit";
import { badRequest } from "@/lib/server/respond";

/** Devices of one address that weren't here before, in a day. */
const FIRST_A_DAY = 20;

/**
 * PUT /api/push/registration, `Authorization: Bearer <the phone's token>`: wake this phone for warnings near these
 * squares (lib/server/push/squares.ts). `{ endpoint, p256dh, auth, squares: ["135:-325"], kinds, level }`: kinds has a
 * bit for each group in the settings (tornado 1, severe thunderstorm 2…), level is 1 for warnings only or 2 for all.
 * A browser sends smaller squares ("135:-325:7") and is served only where that's switched on.
 * Replaces what this phone registered before. 204 when it is kept, 503 when there is no room for more phones.
 */
export async function PUT(req: Request) {
  const watcher = sendingWatcher();
  if (!watcher) return switchedOff();
  const id = phoneOf(req);
  if (id instanceof Response) return id;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const registration = readRegistration(body);
  if (!registration) return badRequest("Send { endpoint, p256dh, auth, squares, kinds, level }");
  if (inBrowser(registration) && !pushWeb()) return switchedOff();
  // Anybody can make up browsers, and there's only room for so many (PUSH_MAX_PHONES).
  if (!watcher.registrations.get(id)) {
    const limit = memoryRateLimit(`push-first:${clientIp(req)}`, FIRST_A_DAY, 86_400_000);
    if (!limit.ok) return tooMany(limit.retryAfterSec);
  }
  try {
    await watcher.registrations.put({ id, ...registration, seenDay: dayOf(Date.now()) });
  } catch {
    return notNow();
  }
  return new Response(null, { status: 204, headers: noStore });
}

/**
 * DELETE /api/push/registration, with the same token: forget this phone. Works where nothing is sent, too. 204 once
 * nothing is left of it, also when there was nothing. Any other answer means it isn't gone yet, and the phone asks again.
 * So the backup copy of the app never says 204: our own server may still have it in its file.
 */
export async function DELETE(req: Request) {
  const id = phoneOf(req);
  if (id instanceof Response) return id;
  try {
    const watcher = sendingWatcher();
    if (watcher) await watcher.registrations.remove(id);
    else await Promise.all([ownServer() && removeFile(pushFolder()), removeFromDatabase(id)]);
    if (!ownServer()) return notNow();
  } catch {
    return notNow();
  }
  return new Response(null, { status: 204, headers: noStore });
}
