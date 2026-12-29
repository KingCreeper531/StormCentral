import "server-only";
import { createHmac } from "node:crypto";
import { sameText, tripSchema, type GoogleConfig, type Trip } from "./google";
import { dropPending, keepPending, PENDING_MINUTES, readPending, type Pending } from "./identities";
import { readBriefCookie, setBriefCookie } from "./session";

const TRIP = "sc_google";
const PENDING = "sc_pending";
const TRIP_MINUTES = 10;

/**
 * The browser keeps it, so it comes back sealed: what it says was allowed (a password that was typed, for whose account)
 * must not be for the browser to write. The key is made from Google's secret, which only this server has.
 */
const seal = (config: GoogleConfig, body: string) => createHmac("sha256", createHmac("sha256", config.secret).update("storm central: trip to google").digest()).update(body).digest("base64url");

export function keepTrip(config: GoogleConfig, trip: Trip) {
  const body = Buffer.from(JSON.stringify({ ...trip, until: Date.now() + TRIP_MINUTES * 60_000 })).toString("base64url");
  return setBriefCookie(TRIP, `${body}.${seal(config, body)}`, TRIP_MINUTES);
}

/** What this browser went to Google with, as this server wrote it and while it lasts. */
export async function readTrip(config: GoogleConfig): Promise<Trip | null> {
  const [body, mark] = ((await readBriefCookie(TRIP)) ?? "").split(".");
  if (!body || !mark || !sameText(mark, seal(config, body))) return null;
  try {
    const { until, ...trip } = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { until: number };
    return until > Date.now() ? tripSchema.parse(trip) : null;
  } catch {
    return null;
  }
}
/** Good for one answer: whatever comes of it, the next one needs a new start. */
export const endTrip = () => setBriefCookie(TRIP, null);

/** Who a provider said is at this browser, while there's no account to open yet. */
export const whoIsPending = async () => readPending(await readBriefCookie(PENDING));
export const setPending = async (p: Pending) => setBriefCookie(PENDING, await keepPending(p), PENDING_MINUTES);
export async function clearPending() {
  await dropPending(await readBriefCookie(PENDING));
  await setBriefCookie(PENDING, null);
}
