import "server-only";
import { createHmac, randomBytes, randomInt } from "node:crypto";
import { sameText, type GoogleConfig, type GooglePerson, type Trip } from "./google";
import { dropPending, keepPending, readPending } from "./identities";

/**
 * Signing in with Google from one of our apps. Google lets nobody sign in inside an app's own window, so the app opens the
 * device's browser. That one has none of the app's cookies, so what it takes to know the answer by is made from the `state`
 * that comes back with it. The browser is then shown six digits, and only the app that began can use them, with the sealed
 * cookie it kept (lib/auth/trip.ts). Whoever sends somebody else a link that began in their own app gets nothing without
 * those digits.
 */
export const APP_MINUTES = 10;
/** The cookie of the browser that shows the digits. */
export const DIGITS = "sc_digits";
const STATE = /^app\.([\w-]{43})\.(\d{13})\.([\w-]{43})$/;

const made = (config: GoogleConfig, what: string, id: string) =>
  createHmac("sha256", createHmac("sha256", config.secret).update(`storm central: google from an app, ${what}`).digest()).update(id).digest("base64url");

const partsOf = (config: GoogleConfig, id: string, until: number) => ({
  app: id,
  state: `app.${id}.${until}.${made(config, "state", `${id}.${until}`)}`,
  nonce: made(config, "nonce", id),
  verifier: made(config, "verifier", id),
});

export const startAppTrip = (config: GoogleConfig) => partsOf(config, randomBytes(32).toString("base64url"), Date.now() + APP_MINUTES * 60_000);

export type AppTrip = Pick<Trip, "nonce" | "verifier"> & { app: string };

/** Which app's trip an answer from Google belongs to. `over`: it was ours, but it took too long. Null: none of an app's. */
export function appTripOf(config: GoogleConfig, state: string | null): AppTrip | "over" | null {
  const [, id, until, mark] = STATE.exec(state ?? "") ?? [];
  if (!id || !sameText(mark!, made(config, "state", `${id}.${until}`))) return null;
  return Number(until) > Date.now() ? partsOf(config, id, Number(until)) : "over";
}

/**
 * The digits are a part of the key it's kept under: wrong ones find nothing. Only this server can make that key, so they can't
 * be tried out as the cookie of somebody who came back from Google (setPending), past the limit on tries.
 */
const keyOf = (config: GoogleConfig, id: string, digits: string) => made(config, "digits", `${id}.${digits}`);

/** Keeps who it is for the app that asked. Returns the digits for the person to type there. */
export async function keepForApp(config: GoogleConfig, id: string, person: GooglePerson): Promise<string> {
  const digits = String(randomInt(1_000_000)).padStart(6, "0");
  // Without an address Google has confirmed it can still open an account it's known to.
  await keepPending({ provider: "google", subject: person.subject, email: person.email ?? "", next: "/" }, keyOf(config, id, digits), APP_MINUTES);
  return digits;
}

/** Who the digits stand for, once. */
export async function takeForApp(config: GoogleConfig, id: string, digits: string): Promise<GooglePerson | null> {
  const key = keyOf(config, id, digits);
  const found = await readPending(key);
  if (!found || !(await dropPending(key))) return null;
  return { subject: found.subject, email: found.email || null };
}

