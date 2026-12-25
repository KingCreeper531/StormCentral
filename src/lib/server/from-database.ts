import "server-only";
import { unstable_rethrow } from "next/navigation";
import { kind } from "../db/status";

/**
 * What a page asks the database for while it's made, or null when the database can't be had: the page says so then,
 * instead of failing as a whole. What Next.js throws for its own purposes ("not found") goes on.
 */
export async function fromDatabase<T extends object>(ask: () => Promise<T>): Promise<T | null> {
  try {
    return await ask();
  } catch (err) {
    unstable_rethrow(err);
    // Only the kind: a message can hold the address or the token.
    console.error("[page] without the database:", kind(err));
    return null;
  }
}
