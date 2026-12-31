import "server-only";
import { createHash } from "node:crypto";

/**
 * Our own check against spam, used while there are no keys for Turnstile (turnstile.ts). The writer's browser solves eight small
 * puzzles for each report: about half a million hashes, a second or two of work, done while somebody writes. We check them with
 * eight. They belong to that one report's key, so nobody can use them for a second one, and sending the same report again needs no
 * new ones. That stops programs that only fill in forms. Whoever really wants to can still write a few: the limits of each
 * connection hold those back, and nothing is public before a moderator has read it.
 * The other half is `solve` in scripts/code-site/reports.js; a test there runs both.
 */
const digest = (s: string) => createHash("sha256").update(s).digest();

/** What the puzzles of a report are made from. Not its secret key: this stands in a header. */
export const printOf = (key: string) => digest(`report:${key}`).toString("hex").slice(0, 32);

/** The print of the report these puzzles were solved for, or null. Cheap enough to come before anything is read. */
export function workedFor(proof: string): string | null {
  if (!/^[0-9a-f]{32}(?:\.\d{1,9}){8}$/.test(proof)) return null;
  const [print = "", ...found] = proof.split(".");
  return found.every((n, i) => digest(`${print}:${i}:${n}`).readUInt16BE(0) === 0) ? print : null;
}

const MOST_LINKS = 3;
/** More links than somebody needs to show us a mistake: that's what spam is for. */
export const tooManyLinks = (...texts: (string | undefined | null)[]) => (texts.join(" ").match(/https?:\/\/|\bwww\./gi)?.length ?? 0) > MOST_LINKS;
