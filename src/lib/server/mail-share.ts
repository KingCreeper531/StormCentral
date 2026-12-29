import "server-only";
import { randomUUID } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { sentMails } from "../db/schema";
import { RESETS_PER_MAILBOX } from "./sign-in-limits";

const DAY = 24 * 60 * 60_000;

/**
 * Our mail goes out through one ordinary mailbox (Gmail's lets 500 a day through). Past that nobody gets a link for a new
 * password, so some of it is for those alone, and codes can't use up what tells an owner that somebody changed their account.
 */
export const MAILS = { all: 400, forResets: 120, codes: 220 } as const;
/** Codes to one mailbox in a day, whoever asks: nobody can flood it, and five tries at each are no way to guess one. */
export const CODES_PER_MAILBOX = 30;
/** Notes of one kind to an owner in a day. Where nobody confirmed the address, it may be a stranger's: one. */
export const NOTES_PER_KIND = 5;

let saidAt = 0;

/**
 * Whether this mail may go out, and counts it. Kept in the database, as every update restarts the server, and asked and
 * counted in one statement, so that a hundred at the same moment aren't more either. `kind`: "reset", "code", or which note.
 */
export async function mayMail(kind: string, userId: string, confirmed = true): Promise<boolean> {
  const now = Date.now();
  const since = now - DAY;
  const db = await getDb();
  const most = kind === "reset" ? RESETS_PER_MAILBOX : kind === "code" ? CODES_PER_MAILBOX : confirmed ? NOTES_PER_KIND : 1;
  const count = (which: ReturnType<typeof sql>) => sql`(SELECT count(*) FROM sent_mails WHERE at > ${since} AND ${which})`;
  const room = sql`${count(sql`1`)} < ${MAILS.all}
    AND (${kind} = 'reset' OR ${count(sql`kind <> 'reset'`)} < ${MAILS.all - MAILS.forResets})
    AND (${kind} <> 'code' OR ${count(sql`kind = 'code'`)} < ${MAILS.codes})`;
  const mine = sql`${count(sql`kind = ${kind} AND user_id = ${userId}`)} < ${most}`;
  await db.delete(sentMails).where(lt(sentMails.at, since));
  const [asked] = await db.all<{ room: number; mine: number }>(sql`SELECT ${room} AS room, ${mine} AS mine`);
  if (!asked?.room && now - saidAt > 60 * 60_000) {
    saidAt = now;
    console.error(`[mail] the day's share is used up (${kind === "reset" ? "all" : kind === "code" ? "codes" : "notes"}): nothing more of that goes out until some of it is a day old`);
  }
  if (!asked?.room || !asked.mine) return false;
  const made = await db.all<{ id: string }>(sql`INSERT INTO sent_mails (id, kind, user_id, at) SELECT ${randomUUID()}, ${kind}, ${userId}, ${now} WHERE ${room} AND ${mine} RETURNING id`);
  return made.length > 0;
}
