import "server-only";
import { createHmac } from "node:crypto";
import { APP_MINUTES } from "./app-trip";
import { sameText, tripSchema, type GoogleConfig, type Trip } from "./google";
import { dropPending, keepPending, PENDING_MINUTES, readPending, type Pending } from "./identities";
import { readBriefCookie, setBriefCookie } from "./session";

const TRIP = "sc_google";
const PENDING = "sc_pending";
const TRIP_MINUTES = 10;
/** An app waits for somebody at Google, and then for the digits as long again. */
const APP_TRIP_MINUTES = 2 * APP_MINUTES;

/**
 * The browser keeps it, so it comes back sealed: what it says was allowed (a password that was typed, for whose account)
 * must not be for the browser to write. The key is made from Google's secret, which only this server has.
 */
const seal = (config: GoogleConfig, body: string) => createHmac("sha256", createHmac("sha256", config.secret).update("storm central: trip to google").digest()).update(body).digest("base64url");

export function keepTrip(config: GoogleConfig, trip: Trip) {
  const minutes = trip.app ? APP_TRIP_MINUTES : TRIP_MINUTES;
  const body = Buffer.from(JSON.stringify({ ...trip, until: Date.now() + minutes * 60_000 })).toString("base64url");
  return setBriefCookie(TRIP, `${body}.${seal(config, body)}`, minutes);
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
