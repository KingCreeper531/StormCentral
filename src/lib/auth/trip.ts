import "server-only";
import { readBriefCookie, setBriefCookie } from "./session";
import { dropPending, keepPending, PENDING_MINUTES, readPending, type Pending } from "./identities";
import { tripSchema, type Trip } from "./google";

const TRIP = "sc_google";
const PENDING = "sc_pending";
const TRIP_MINUTES = 10;

export const keepTrip = (trip: Trip) => setBriefCookie(TRIP, Buffer.from(JSON.stringify(trip)).toString("base64url"), TRIP_MINUTES);

/** Good for one answer: whatever comes of it, the next one needs a new start. */
export async function takeTrip(): Promise<Trip | null> {
  const kept = await readBriefCookie(TRIP);
  if (!kept) return null;
  await setBriefCookie(TRIP, null);
  try {
    return tripSchema.parse(JSON.parse(Buffer.from(kept, "base64url").toString("utf8")));
  } catch {
    return null;
  }
}

/** Who a provider said is at this browser, while there's no account to open yet. */
export const whoIsPending = async () => readPending(await readBriefCookie(PENDING));
export const setPending = async (p: Pending) => setBriefCookie(PENDING, await keepPending(p), PENDING_MINUTES);
export async function clearPending() {
  await dropPending(await readBriefCookie(PENDING));
  await setBriefCookie(PENDING, null);
}
