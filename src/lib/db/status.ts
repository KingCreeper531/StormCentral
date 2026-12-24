import "server-only";
import { sql } from "drizzle-orm";
import { databaseUrl, getDb } from "./client";

/** "checking" until there's a result recent enough to say anything about now. */
export type DatabaseState = "up" | "down" | "checking";

/** However often the health address is asked, the database is asked once a minute at most. */
const ASK_EVERY_MS = 60_000;
/** A database slower than this is as good as down for whoever is signing in. */
const GIVE_UP_MS = 10_000;
/** Nobody may ask for hours, and a result that old would be passed off as today's. */
const TRUST_MS = 5 * 60_000;

let last: { state: "up" | "down"; at: number } | null = null;
let askedAt = -Infinity;

/**
 * Whether sign-in, spotter posts and profiles have their database, from the last time it was asked; null when none is
 * configured. Never waits: when a new look is due it is handed to `later`, to run once the answer is out.
 */
export function databaseState(later: (work: () => Promise<void>) => void): DatabaseState | null {
  if (!databaseUrl()) return null;
  const now = Date.now();
  if (now - askedAt >= ASK_EVERY_MS) {
    askedAt = now;
    later(look);
  }
  return last && now - last.at < TRUST_MS ? last.state : "checking";
}

async function look(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(), { code: "no answer" })), GIVE_UP_MS);
  });
  try {
    await Promise.race([getDb().then((db) => db.run(sql`select 1`)), tooSlow]);
    last = { state: "up", at: Date.now() };
  } catch (err) {
    // Once per outage, and only the kind of error: a message can hold the address or the token.
    if (last?.state !== "down") console.error("[db] can't be used:", kind(err));
    last = { state: "down", at: Date.now() };
  } finally {
    clearTimeout(timer);
  }
}

/** An error is often wrapped in another that only names the query: the first one to say more. */
export function kind(err: unknown): string {
  for (let e = err; e instanceof Error; e = e.cause) {
    const said = /HTTP status \d{3}/.exec(e.message)?.[0] ?? (e as { code?: string }).code;
    if (said) return said;
  }
  return err instanceof Error ? err.name : "unknown error";
}
