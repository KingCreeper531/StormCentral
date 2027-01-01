import { APP_MINUTES, appTripOf, DIGITS, keepForApp, type AppTrip } from "@/lib/auth/app-trip";
import { appPage } from "@/lib/auth/app-page";
import { arrive, withWord, type Problem } from "@/lib/auth/arrive";
import { askGoogle, googleConfig, GoogleFailed, sameText, type GoogleConfig, type GooglePerson } from "@/lib/auth/google";
import { setBriefCookie } from "@/lib/auth/session";
import { endTrip, readTrip } from "@/lib/auth/trip";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

/** Always a page of ours, by its path alone: the browser fills in where it is. */
const go = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
/** Google sends the browser back here. */
export async function GET(req: Request) {
  const config = googleConfig();
  const q = new URL(req.url).searchParams;
  // Begun in one of our apps: this is the device's browser, which knows nothing of it and isn't signed in by it.
  const app = config && appTripOf(config, q.get("state"));
  if (config && app) return forApp(req, config, app, q);
  const trip = config && (await readTrip(config));
  const problem = (word: Problem) => {
    if (trip && trip.why !== "in") return go(withWord(trip.next, "google", word));
    const next = trip && trip.next !== "/" ? `&next=${encodeURIComponent(trip.next)}` : "";
    return go(`/login?problem=${word}${next}`);
  };
  if (!config) return problem("setup");
  // Not what this browser asked for: a link from somewhere. What is under way stays under way.
  if (!trip || !sameText(q.get("state") ?? "", trip.state)) return problem("late");
  await endTrip();
  // Sent by some: which of several providers answered.
  const iss = q.get("iss");
  if (iss && iss !== "https://accounts.google.com") return problem("late");
  if (q.has("error")) return problem(q.get("error") === "access_denied" ? "cancelled" : "google");
  const code = q.get("code");
  if (!code || code.length > 2000) return problem("google");
  if (!(await rateLimit(`google-back:${clientIp(req)}`, 60, 15 * 60_000)).ok) return problem("busy");

  let person: GooglePerson;
  try {
    person = await askGoogle(config, code, trip);
  } catch (err) {
    if (!(err instanceof GoogleFailed)) throw err;
    console.error(`[google] signing in failed: ${err.message}${err.setup ? " (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET or the callback address isn't right)" : ""}`);
    return problem(err.setup ? "setup" : "google");
  }

  const came = await arrive(trip, person);
  return "to" in came ? go(came.to) : problem(came.problem);
}

/** Who it is waits for the app, and this browser is shown the digits that fetch it there (../code: seen again after a reload). */
async function forApp(req: Request, config: GoogleConfig, app: AppTrip | "over", q: URLSearchParams) {
  const iss = q.get("iss");
  if (app === "over" || (iss && iss !== "https://accounts.google.com")) return appPage(req, { problem: "late" });
  if (q.has("error")) return appPage(req, { problem: q.get("error") === "access_denied" ? "cancelled" : "google" });
  const code = q.get("code");
  if (!code || code.length > 2000) return appPage(req, { problem: "google" });
  if (!(await rateLimit(`google-back:${clientIp(req)}`, 60, 15 * 60_000)).ok) return appPage(req, { problem: "busy" });
  try {
    const digits = await keepForApp(config, app.app, await askGoogle(config, code, app));
    await setBriefCookie(DIGITS, digits, APP_MINUTES);
    return go("/api/auth/google/code");
  } catch (err) {
    if (!(err instanceof GoogleFailed)) throw err;
    console.error(`[google] signing in from an app failed: ${err.message}`);
    return appPage(req, { problem: err.setup ? "setup" : "google" });
  }
}
