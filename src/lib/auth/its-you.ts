import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { users } from "../db/schema";
import { NO_PASSWORD } from "./identities";
import { verifyPassword } from "./password";
import { signedInJustNow } from "./session";

/** `hash`: what the account's password was when it was checked, to be asked for again when something is written. */
export type Proof = { no: { error: string; again?: true } } | { hash: string };

/**
 * Before anything that would hand an account to somebody else for good, a session alone isn't enough: a password is
 * typed again, and an account without one has to have been signed in to just now. `wrong`: what to say to a wrong one.
 * `orJustNow`: having signed in just now is enough with one too, for what is offered right after it.
 */
export async function itsYou(userId: string, password: string | undefined, wrong: string, { orJustNow = false } = {}): Promise<Proof> {
  const [row] = await (await getDb()).select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!row) return { no: { error: wrong } };
  if (row.hash === NO_PASSWORD) return (await signedInJustNow()) ? row : { no: { error: "Sign in once more first, to show that it's you.", again: true } };
  if (orJustNow && password === undefined && (await signedInJustNow())) return row;
  return password && (await verifyPassword(password, row.hash)) ? row : { no: { error: wrong } };
}
