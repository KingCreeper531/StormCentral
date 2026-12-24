/**
 * What our server is told about this browser, from the page and from the service worker: where its push service has it,
 * the map squares of its places (server/push/squares.ts), and which warnings are wanted. No place, no name.
 */
import { ALERT_CATEGORIES } from "../alerting/types";
import { watchedPlaces } from "../alerting/watch";
import { smallSquareAt } from "../server/push/squares";
import type { PushConfig, PushState } from "./store";

/** Registered again after so long, so that our server knows it's still there. It forgets a browser after sixty days. */
export const RENEW_MS = 24 * 3_600_000;
const TIMEOUT_MS = 10_000;

/** The body for PUT /api/push/registration, or null without a subscription that can be used or a place. */
export function registrationOf(cfg: PushConfig, subscription: PushSubscriptionJSON): string | null {
  const { endpoint, keys } = subscription;
  const squares = [...new Set(watchedPlaces(cfg).map((p) => smallSquareAt(Math.min(p.lat, 89.9), p.lon)))].sort();
  const kinds = ALERT_CATEGORIES.reduce((bits, c, i) => bits | (cfg.settings.categories?.[c.id] === false ? 0 : 1 << i), 0);
  if (!endpoint || !keys?.p256dh || !keys.auth || !squares.length || !kinds) return null;
  return JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth, squares, kinds, level: cfg.settings.level === "all" ? 2 : 1 });
}

export const askServer = (path: "registration" | "test", method: string, token: string, body?: string) =>
  fetch(`/api/push/${path}`, { method, cache: "no-store", headers: { Authorization: `Bearer ${token}`, ...(body && { "Content-Type": "application/json" }) }, body, signal: AbortSignal.timeout(TIMEOUT_MS) });

/** Registers, and says what came of it: the state to keep. */
export async function register(state: PushState, body: string, now: number): Promise<PushState> {
  const rest: PushState = { ...state };
  delete rest.problem;
  try {
    const res = await askServer("registration", "PUT", state.token, body);
    if (res.ok) return { ...rest, registered: body, registeredAt: now };
    return { ...rest, problem: res.status === 404 ? "off" : res.status === 503 ? "full" : "server" };
  } catch {
    return { ...rest, problem: "server" };
  }
}
