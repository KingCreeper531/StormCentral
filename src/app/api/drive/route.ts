import { airportsNow } from "@/lib/feeds/aviation";
import { trueNow } from "@/lib/feeds/true-time";
import type { DriveAnswer } from "@/lib/drive/answer";
import { DRIVES } from "@/lib/drive/setting";
import { makeTrip } from "@/lib/drive/trip";
import { readJson } from "@/lib/server/body";
import { nwsMap } from "@/lib/server/nws-map";
import { clientIp, memoryRateLimit } from "@/lib/server/rate-limit";
import { townNear } from "@/lib/server/town-near";
import { exactOf } from "@/lib/server/zone-shapes";

/** The drive server beside the app (drive-server/): only reachable from this machine. */
const SERVER = process.env.DRIVE_SERVER ?? "http://127.0.0.1:8091";
const WAIT_MS = 10_000;
const AIRPORTS_MS = 1_500;
/** Somebody trying times of leaving. */
const PER_IP_PER_MINUTE = 20;
/** On a busy day warnings and radar come first: more than these at a time are told to come again. */
const AT_ONCE = 8;
let underWay = 0;
/** The list of alerts is refreshed every minute; one this old has something wrong with it. */
const OLD_MS = 5 * 60_000;

const say = (status: number, error: string, headers: HeadersInit = {}) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });

const placeOf = (p: unknown) => {
  const { lat, lon } = (p ?? {}) as { lat?: unknown; lon?: unknown };
  return typeof lat === "number" && typeof lon === "number" && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
};

/**
 * POST /api/drive { from: { lat, lon }, to, leave } → a Trip (lib/drive/trip.ts): what's likely on the way. The places
 * are in the body, so they are in no address, no log and no cache, and nothing of them is kept.
 */
export async function POST(req: Request) {
  if (!DRIVES) return say(404, "off");
  const limit = memoryRateLimit(`drive:${clientIp(req)}`, PER_IP_PER_MINUTE, 60_000);
  if (!limit.ok) return say(429, "busy", { "Retry-After": String(limit.retryAfterSec) });
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const asked = (body ?? {}) as { from?: unknown; to?: unknown; leave?: unknown };
  const [from, to] = [placeOf(asked.from), placeOf(asked.to)];
  if (!from || !to || typeof asked.leave !== "number") return say(400, "from, to and leave are needed");
  if (underWay >= AT_ONCE) return say(503, "busy", { "Retry-After": "20" });
  underWay++;
  try {
    return await tripFor(from, to, asked.leave);
  } finally {
    underWay--;
  }
}

async function tripFor(from: { lat: number; lon: number }, to: { lat: number; lon: number }, wanted: number): Promise<Response> {
  // Somebody who leaves "now" pressed a moment ago.
  const leave = Math.max(wanted, trueNow());
  const [answer, alerts, airports] = await Promise.all([
    fetch(`${SERVER}/drive`, { method: "POST", body: JSON.stringify({ from, to, leave }), signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" })
      .then(async (res) => ({ status: res.status, body: (await res.json()) as DriveAnswer | { error: string } }))
      .catch(() => null),
    nwsMap().catch(() => ({ alerts: [], missing: null, asOf: undefined })),
    // An extra: nobody waits long for it. The map's file, which is there most of the time.
    Promise.race([airportsNow().catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), AIRPORTS_MS))]),
  ]);
  if (!answer) return say(503, "away");
  if ("error" in answer.body) return say(answer.status, answer.body.error);
  const now = trueNow();
  const old = alerts.asOf !== undefined && now - alerts.asOf > OLD_MS;
  // Neither the list nor a single warning: nothing was looked at.
  const none = alerts.missing === null && !alerts.alerts.length;
  const trip = await makeTrip(answer.body, [from, to], leave, { alerts: alerts.alerts, incomplete: old || alerts.missing === null || alerts.missing.length > 0, checked: none ? null : (alerts.asOf ?? now), age: now - (alerts.asOf ?? now), exact: exactOf, airports }, (p) => townNear(p).catch(() => null));
  return Response.json(trip, { headers: { "Cache-Control": "no-store" } });
}
