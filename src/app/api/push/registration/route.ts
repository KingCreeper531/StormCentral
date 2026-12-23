import { readJson } from "@/lib/server/body";
import { noStore, notNow, phoneOf, readRegistration, switchedOff } from "@/lib/server/push/request";
import { dayOf, removeFromDatabase } from "@/lib/server/push/registrations";
import { pushWatcher, sendingWatcher } from "@/lib/server/push/watch";
import { badRequest } from "@/lib/server/respond";

/** An address, two keys and up to twenty squares. */
const MAX_BYTES = 4096;

/**
 * PUT /api/push/registration, `Authorization: Bearer <the phone's token>`: wake this phone for warnings near these
 * squares (lib/server/push/squares.ts). `{ endpoint, p256dh, auth, squares: ["135:-325"], kinds, level }`: kinds has a
 * bit for each group in the settings (tornado 1, severe thunderstorm 2…), level is 1 for warnings only or 2 for all.
 * Replaces what this phone registered before. 204 when it is kept.
 */
export async function PUT(req: Request) {
  const watcher = sendingWatcher();
  if (!watcher) return switchedOff();
  const id = phoneOf(req);
  if (id instanceof Response) return id;
  const body = await readJson(req, MAX_BYTES);
  if (body instanceof Response) return body;
  const registration = readRegistration(body);
  if (!registration) return badRequest("Send { endpoint, p256dh, auth, squares, kinds, level }");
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
 */
export async function DELETE(req: Request) {
  const id = phoneOf(req);
  if (id instanceof Response) return id;
  try {
    await (pushWatcher()?.registrations.remove(id) ?? removeFromDatabase(id));
  } catch {
    return notNow();
  }
  return new Response(null, { status: 204, headers: noStore });
}
