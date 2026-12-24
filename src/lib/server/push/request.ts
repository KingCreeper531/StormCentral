/** The phones' side of the push routes (app/api/push): who asks, and whether what it registers can be used. */
import { createHash } from "node:crypto";
import { forbidden, sameOrigin, tooMany, unauthorized } from "../guard";
import { clientNetwork, memoryRateLimit } from "../rate-limit";
import { validPhoneKeys } from "./crypto";
import { pushTest } from "./keys";
import { ALL_KINDS } from "./news";
import type { Registration } from "./registrations";
import { validSquare } from "./squares";

export const noStore = { "Cache-Control": "no-store" };

/** Warnings aren't sent from here. For a phone that means "try again later", never "switched off". */
export const switchedOff = () => Response.json({ off: true }, { status: 404, headers: noStore });

/** Our own trouble: the phone tries again later. */
export const notNow = () => Response.json({ error: "Try again later" }, { status: 503, headers: { ...noStore, "Retry-After": "600" } });

/**
 * The phone's id: the hash of a token that it made up and only it has. Or the answer that turns it away. Many phones
 * of one mobile network share an address, so an address may ask often; it's only counted, in memory. That keeps nobody
 * from making phones up: how many there can be in all is the limit for that (registrations.ts).
 */
export function phoneOf(req: Request): string | Response {
  if (req.headers.has("origin") && !sameOrigin(req)) return forbidden();
  const limit = memoryRateLimit(`push:${clientNetwork(req)}`, 120, 3_600_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const token = /^Bearer ([\w-]{43})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  return token ? createHash("sha256").update(token).digest("base64url") : unauthorized();
}

/** We call this address, so it can only be one that Google gives a phone (PushRegistration.java makes these). */
function validEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1000) return false;
  try {
    const url = new URL(value);
    const known = url.origin === "https://fcm.googleapis.com" || (!!pushTest().service && url.origin === pushTest().service);
    // The same text as we'd write it: no user, query, port or detour in it.
    return known && value === `${url.origin}${url.pathname}` && /^\/fcm\/send\/[\w:-]{10,}$/.test(url.pathname);
  } catch {
    return false;
  }
}

/** A phone has ten places and the one it is at. */
const MAX_SQUARES = 20;

const whole = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= max;

/** `{ endpoint, p256dh, auth, squares, kinds, level }`, or null when any of it is not as it should be. */
export function readRegistration(body: unknown): Omit<Registration, "id" | "seenDay"> | null {
  const { endpoint, p256dh, auth, squares, kinds, level } = (body ?? {}) as Record<string, unknown>;
  if (!validEndpoint(endpoint) || typeof p256dh !== "string" || typeof auth !== "string" || !validPhoneKeys(p256dh, auth)) return null;
  if (!Array.isArray(squares) || !squares.length || squares.length > MAX_SQUARES || !whole(kinds, ALL_KINDS) || !whole(level, 2)) return null;
  const valid = squares.map(validSquare);
  return valid.includes(null) ? null : { endpoint, p256dh, auth, squares: [...new Set(valid as string[])].sort(), kinds, level };
}
