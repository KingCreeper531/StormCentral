import { PasswordsBusy } from "../auth/password";
import { suspensionText } from "../community-more";

/**
 * CSRF defence for cookie-authenticated mutations: browsers always send
 * `Origin` on cross-site POST/DELETE, so requiring it to match our host
 * blocks forged requests even before SameSite=Lax does.
 *
 * `ALLOWED_HOST` pins the host as well. The desktop app's loopback server
 * sets it, so a DNS-rebinding page (whose Origin and Host agree with each
 * other) can't write to the local database.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const pinned = process.env.ALLOWED_HOST;
  if (pinned && host !== pinned) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const forbidden = (message = "Forbidden") =>
  Response.json({ error: message }, { status: 403, headers: { "Cache-Control": "no-store" } });

export const unauthorized = () =>
  Response.json({ error: "Sign in required" }, { status: 401, headers: { "Cache-Control": "no-store" } });

export const tooMany = (retryAfterSec: number, error = "Too many requests — slow down.") =>
  Response.json(
    { error },
    { status: 429, headers: { "Retry-After": String(retryAfterSec), "Cache-Control": "no-store" } },
  );

/** Writes from a suspended account are refused with the suspension's end date. */
export function suspended(user: { suspendedUntil: number | null }): Response | null {
  if (user.suspendedUntil == null) return null;
  return Response.json({ error: suspensionText(user.suspendedUntil) }, { status: 403, headers: { "Cache-Control": "no-store" } });
}

/** For the routes that check a password: when too many are being checked already, "try again in a few seconds" instead of an error. */
export const unlessBusy = (handler: (req: Request) => Promise<Response>) => async (req: Request) => {
  try {
    return await handler(req);
  } catch (err) {
    if (err instanceof PasswordsBusy) return tooMany(5);
    throw err;
  }
};
