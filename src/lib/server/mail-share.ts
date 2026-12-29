import "server-only";
import { randomUUID } from "node:crypto";
import { lt, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db/client";
import { sentMails } from "../db/schema";

const DAY = 24 * 60 * 60_000;

/**
 * Our mail goes out through one ordinary mailbox (Gmail's lets 500 a day through). Past that nobody gets a link for a new
 * password. So each kind has a share the others can't use up, and of each only a part is for accounts anybody can make by
 * the dozen: those made in the last day, and for notes also those whose address nobody confirmed.
 */
export const MAILS = {
  all: 400,
  codes: { all: 220, new: 60 },
  notes: { all: 60, unsure: 30, new: 15 },
  /** What the others leave, at least 120. */
  resets: { new: 30 },
} as const;
/** To one account in a day, whoever asks: nobody can flood a mailbox, and five tries at each code are no way to guess one. */
export const PER_ACCOUNT = { code: 30, reset: 30, note: 5, noteToUnsure: 1 } as const;

export interface Recipient {
  id: string;
  createdAt: number;
  emailConfirmedAt: number | null;
}

let saidAt = 0;

/**
 * Whether this mail may go out, and counts it. Kept in the database, as every update restarts the server, and asked and
 * counted in one statement, so that a hundred at the same moment aren't more either. `kind`: "reset", "code", or which note.
 */
export async function mayMail(kind: string, to: Recipient): Promise<boolean> {
  const now = Date.now();
  const since = now - DAY;
  const standing = to.createdAt > since ? "new" : to.emailConfirmedAt === null ? "unconfirmed" : "known";
  const count = (which: SQL) => sql`(SELECT count(*) FROM sent_mails WHERE at > ${since} AND ${which})`;
  const under = (most: number, which: SQL) => sql`${count(which)} < ${most}`;
  const isNew = sql`standing = 'new'`;
  const note = sql`kind NOT IN ('code', 'reset')`;
  const room = [under(MAILS.all, sql`1`)];
  let mine: number;
  if (kind === "reset") {
    mine = PER_ACCOUNT.reset;
    if (standing === "new") room.push(under(MAILS.resets.new, sql`kind = 'reset' AND ${isNew}`));
  } else if (kind === "code") {
    mine = PER_ACCOUNT.code;
    room.push(under(MAILS.codes.all, sql`kind = 'code'`));
    if (standing === "new") room.push(under(MAILS.codes.new, sql`kind = 'code' AND ${isNew}`));
  } else {
    mine = standing === "known" ? PER_ACCOUNT.note : PER_ACCOUNT.noteToUnsure;
    room.push(under(MAILS.notes.all, note));
    if (standing !== "known") room.push(under(MAILS.notes.unsure, sql`${note} AND standing <> 'known'`));
    if (standing === "new") room.push(under(MAILS.notes.new, sql`${note} AND ${isNew}`));
  }
  const free = sql.join(room, sql` AND `);
  const own = under(mine, sql`kind = ${kind} AND user_id = ${to.id}`);
  const db = await getDb();
  await db.delete(sentMails).where(lt(sentMails.at, since));
  const made = await db.all<{ id: string }>(
    sql`INSERT INTO sent_mails (id, kind, user_id, standing, at) SELECT ${randomUUID()}, ${kind}, ${to.id}, ${standing}, ${now} WHERE ${free} AND ${own} RETURNING id`,
  );
  if (made.length) return true;
  if (now - saidAt > 60 * 60_000) {
    const [asked] = await db.all<{ free: number }>(sql`SELECT (${free}) AS free`);
    if (!asked?.free) {
      saidAt = now;
      console.error(`[mail] a share of the day's mails is used up (${kind}, ${standing} account): nothing more of that goes out until some of it is a day old`);
    }
  }
  return false;
}
