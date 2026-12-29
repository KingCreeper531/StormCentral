import { withoutCopies } from "@/lib/alerts";
import { trueNow } from "@/lib/feeds/true-time";
import type { DriveAnswer } from "@/lib/drive/answer";
import { DRIVES } from "@/lib/drive/setting";
import { makeTrip } from "@/lib/drive/trip";
import { STAND_IN_OLDEST_MS } from "@/lib/own-forecast";
import { readJson } from "@/lib/server/body";
import { crossings } from "@/lib/server/crossings";
import { airports, nwsMap, stormList } from "@/lib/server/nws-map";
import { clientIp, memoryRateLimit } from "@/lib/server/rate-limit";
import { townNear } from "@/lib/server/town-near";
import { driveFrom } from "@/lib/server/worker-answers";
import { askWorker, isRecent } from "@/lib/server/workers";
import { exactOf } from "@/lib/server/zone-shapes";

/** The longest way takes the drive server two seconds, and one is worked on at a time. Nothing else can answer in its place. */
const WAIT_MS = 10_000;
/** The weather service that hangs, and then the archive. */
const STORMS_MS = 8_000;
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

/** What the drive server says when there's no way to tell of, and with what status. Anything else is no answer. */
const SAYS: Record<string, number> = { "no way": 404, "too long": 422, outside: 422, busy: 503, "leave is too early or too late": 400 };
/** It works on one at a time. The others wait here, so that a rush never looks as if it were away. */
const OUT = 4;
let out = 0;
const queue: (() => void)[] = [];
async function askDrive(question: object): Promise<DriveAnswer | string | null> {
  if (out >= OUT) await new Promise<void>((go) => queue.push(go));
  else out++;
  try {
    const { status, body } = await askWorker("drive", "/drive", { ms: WAIT_MS, most: 1_000_000, init: { method: "POST", body: JSON.stringify(question) } });
    const error = (body as { error?: unknown } | null)?.error;
    if (status !== 200) return typeof error === "string" && Object.hasOwn(SAYS, error) ? error : null;
    // The drive server looks at the age itself, by its own clock. This is the app's: the way is still right then, the weather isn't.
    return driveFrom(body, (run) => isRecent(run, STAND_IN_OLDEST_MS));
  } finally {
    // Whoever is next takes this one's place.
    const next = queue.shift();
    if (next) next();
    else out--;
  }
}

async function tripFor(from: { lat: number; lon: number }, to: { lat: number; lon: number }, wanted: number): Promise<Response> {
  // Somebody who leaves "now" pressed a moment ago.
  const leave = Math.max(wanted, trueNow());
  const within = <T>(ms: number, asked: Promise<T>): Promise<T | null> => Promise.race([asked.catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);
  const [answer, map, storms, reports] = await Promise.all([
    askDrive({ from, to, leave }).catch(() => null),
    nwsMap().catch(() => ({ alerts: [], missing: null, asOf: undefined })),
    within(STORMS_MS, stormList()),
    // An extra: nobody waits long for it. It's there most of the time.
    within(AIRPORTS_MS, airports()),
  ]);
  if (!answer) return say(503, "away");
  if (typeof answer === "string") return say(SAYS[answer]!, answer);
  const now = trueNow();
  const old = map.asOf !== undefined && now - map.asOf > OLD_MS;
  // The map's list has a storm's warning up to ten minutes late while the weather service itself doesn't answer. The
  // country's list then is an archive's, or an old one: it can name warnings, but never say that there are no others.
  const known = new Set(map.alerts.map((a) => a.id));
  const alerts = withoutCopies([...map.alerts, ...(storms?.alerts ?? []).filter((a) => !known.has(a.id))]);
  const sure = !!storms && !storms.from && !storms.old && !storms.unread && !storms.noOutline?.length;
  // Neither the list nor a single warning: nothing was looked at.
  const none = map.missing === null && !alerts.length;
  const trip = await makeTrip(answer, [from, to], leave, { alerts, incomplete: old || !sure || map.missing === null || map.missing.length > 0, checked: none ? null : (map.asOf ?? now), age: now - (map.asOf ?? now), exact: exactOf, airports: reports, crossings }, (p) => townNear(p).catch(() => null));
  return Response.json(trip, { headers: { "Cache-Control": "no-store" } });
}
