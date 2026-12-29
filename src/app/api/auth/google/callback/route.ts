import { askGoogle, googleConfig, GoogleFailed, sameText, type GooglePerson } from "@/lib/auth/google";
import { accountOf, joinAccount, stillOpens, waysIn, type Person } from "@/lib/auth/identities";
import { createSession, destroySession, getSessionUser, whileSignedIn } from "@/lib/auth/session";
import { clearPending, endTrip, readTrip, setPending } from "@/lib/auth/trip";
import { safeNext } from "@/lib/safe-next";
import { tellOwner } from "@/lib/server/owner-mail";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

/**
 * What the page then says in one sentence. `late`: it took too long, or it isn't the answer to what this browser asked.
 * `unconfirmed`: Google hasn't confirmed the address. `taken`: that Google account opens another account here, or this
 * one has a Google account already. `other`: not the Google account that opens this one.
 * `paused`: it waits for whoever has the account's mailbox (lib/auth/codes.ts).
 */
type Problem = "cancelled" | "late" | "google" | "setup" | "unconfirmed" | "taken" | "other" | "paused" | "busy";

/** Always a page of ours, by its path alone: the browser fills in where it is. */
const go = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
const withWord = (path: string, name: string, word: string) => {
  const url = new URL(safeNext(path), "https://here.invalid");
  url.searchParams.set(name, word);
  return url.pathname + url.search + url.hash;
};

/** Google sends the browser back here. */
export async function GET(req: Request) {
  const config = googleConfig();
  const trip = config && (await readTrip(config));
  const problem = (word: Problem) => {
    if (trip && trip.why !== "in") return go(withWord(trip.next, "google", word));
    const next = trip && trip.next !== "/" ? `&next=${encodeURIComponent(trip.next)}` : "";
    return go(`/login?problem=${word}${next}`);
  };
  if (!config) return problem("setup");
  const q = new URL(req.url).searchParams;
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

  const opens = await accountOf("google", person.subject);
  if (trip.why === "in") {
    if (opens) {
      if (!(await createSession(opens, stillOpens("google", person.subject)))) return problem((await waysIn(opens)).paused ? "paused" : "late");
      await clearPending();
      return go(safeNext(trip.next));
    }
    if (!person.email) return problem("unconfirmed");
    // Not here yet. An account with the same address is never opened by itself: see lib/auth/identities.ts.
    await clearPending();
    await setPending({ provider: "google", ...(person as Person), next: safeNext(trip.next) });
    return go("/login?step=google");
  }

  // Both of these are about the account that was signed in when it began, and still has to be.
  const me = await getSessionUser();
  if (!me || me.id !== trip.user) return problem("late");
  if (trip.why === "again") {
    if (opens !== me.id) return problem("other");
    await destroySession();
    if (!(await createSession(me.id, stillOpens("google", person.subject)))) return problem("late");
    return go(withWord(trip.next, "google", "again"));
  }
  if (!person.email) return problem("unconfirmed");
  // Reset meanwhile, the account's sessions are over, and with them what was allowed here.
  if (!(await joinAccount("google", person as Person, me.id, await whileSignedIn(me.id)))) return problem((await getSessionUser()) ? "taken" : "late");
  tellOwner(me.id, "google", trip.lang);
  return go(withWord(trip.next, "google", "joined"));
}
