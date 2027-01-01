import "server-only";
import { safeNext } from "@/lib/safe-next";
import { tellOwner } from "@/lib/server/owner-mail";
import type { GooglePerson, Trip } from "./google";
import { accountOf, joinAccount, stillOpens, waysIn, type Person } from "./identities";
import { createSession, destroySession, getSessionUser, whileSignedIn } from "./session";
import { clearPending, setPending } from "./trip";

/**
 * What the page then says in one sentence. `late`: it took too long, or it isn't the answer to what this browser asked.
 * `unconfirmed`: Google hasn't confirmed the address. `taken`: that Google account opens another account here, or this
 * one has a Google account already. `other`: not the Google account that opens this one.
 * `paused`: it waits for whoever has the account's mailbox (lib/auth/codes.ts).
 */
export type Problem = "cancelled" | "late" | "google" | "setup" | "unconfirmed" | "taken" | "other" | "paused" | "busy";

export const withWord = (path: string, name: string, word: string) => {
  const url = new URL(safeNext(path), "https://here.invalid");
  url.searchParams.set(name, word);
  return url.pathname + url.search + url.hash;
};

/** Back from Google, and it's known who it is: signs them in, or does what the way there was for. Where to go then, or what went wrong. */
export async function arrive(trip: Trip, person: GooglePerson): Promise<{ to: string } | { problem: Problem }> {
  const opens = await accountOf("google", person.subject);
  if (trip.why === "in") {
    if (opens) {
      if (!(await createSession(opens, stillOpens("google", person.subject)))) return { problem: (await waysIn(opens)).paused ? "paused" : "late" };
      await clearPending();
      return { to: safeNext(trip.next) };
    }
    if (!person.email) return { problem: "unconfirmed" };
    // Not here yet. An account with the same address is never opened by itself: see lib/auth/identities.ts.
    await clearPending();
    await setPending({ provider: "google", ...(person as Person), next: safeNext(trip.next) });
    return { to: "/login?step=google" };
  }

  // Both of these are about the account that was signed in when it began, and still has to be.
  const me = await getSessionUser();
  if (!me || me.id !== trip.user) return { problem: "late" };
  if (trip.why === "again") {
    if (opens !== me.id) return { problem: "other" };
    await destroySession();
    if (!(await createSession(me.id, stillOpens("google", person.subject)))) return { problem: "late" };
    return { to: withWord(trip.next, "google", "again") };
  }
  if (!person.email) return { problem: "unconfirmed" };
  // Reset meanwhile, the account's sessions are over, and with them what was allowed here.
  if (!(await joinAccount("google", person as Person, me.id, await whileSignedIn(me.id)))) return { problem: (await getSessionUser()) ? "taken" : "late" };
  tellOwner(me.id, "google", trip.lang);
  return { to: withWord(trip.next, "google", "joined") };
}
