import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { users } from "../db/schema";
import { NO_PASSWORD } from "./identities";
import { verifyPassword } from "./password";
import { signedInJustNow } from "./session";

/**
 * Before anything that would hand an account to somebody else for good, a session alone isn't enough: a password is
 * typed again, and an account without one has to have been signed in to just now. Null when it's them; else what to say.
 */
export async function notYou(userId: string, password: string | undefined, wrong: string): Promise<{ error: string; again?: true } | null> {
  const [row] = await (await getDb()).select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!row) return { error: wrong };
  if (row.hash === NO_PASSWORD) return (await signedInJustNow()) ? null : { error: "Sign in once more first, to show that it's you.", again: true };
  return password && (await verifyPassword(password, row.hash)) ? null : { error: wrong };
}
