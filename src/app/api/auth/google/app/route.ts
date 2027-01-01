import { takeForApp } from "@/lib/auth/app-trip";
import { arrive } from "@/lib/auth/arrive";
import { googleConfig } from "@/lib/auth/google";
import { endTrip, readTrip } from "@/lib/auth/trip";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany, unlessBusy } from "@/lib/server/guard";
import { clientIp, rateLimit, uncount } from "@/lib/server/rate-limit";
import { FAILED_PER_IP, LOGIN_WINDOW_MS } from "@/lib/server/sign-in-limits";

const TRIES = 5;
const no = (error: string, status: number) => Response.json({ error, field: "code" }, { status, headers: { "Cache-Control": "no-store" } });

/** One of our apps with the six digits the device's browser showed after Google. Only the app that began can use them. */
export const POST = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  // The same counter as wrong passwords.
  const from = `login-ip:${clientIp(req)}`;
  const ip = await rateLimit(from, FAILED_PER_IP, LOGIN_WINDOW_MS);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const config = googleConfig();
  const trip = config && (await readTrip(config));
  if (!config || !trip?.app) return no("That took too long. Start again with Google.", 410);
  const digits = String((body as { code?: unknown } | null)?.code ?? "").slice(0, 100).replace(/\D/g, "");
  if (digits.length !== 6) return no("Enter the six digits from your browser", 400);
  if (!(await rateLimit(`google-app:${trip.app}`, TRIES, 30 * 60_000)).ok) return no("That took too long. Start again with Google.", 410);
  const person = await takeForApp(config, trip.app, digits);
  if (!person) return no("Those aren't the digits. Look at your browser once more.", 401);
  await endTrip();
  await uncount(from);
  const came = await arrive(trip, person);
  const next = trip.next === "/" ? "" : `&next=${encodeURIComponent(trip.next)}`;
  return Response.json({ to: "to" in came ? came.to : `/login?problem=${came.problem}${next}` }, { headers: { "Cache-Control": "no-store" } });
});
