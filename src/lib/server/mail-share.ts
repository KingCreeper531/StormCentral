import "server-only";
import { randomUUID } from "node:crypto";
import { lt, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db/client";
import { sentMails } from "../db/schema";

const DAY = 24 * 60 * 60_000;

/**
 * How many mails go out in a day. Links for a new password, codes and notes to owners each have a share of their own, and
 * within it a part for addresses that aren't confirmed yet. Codes and links have a reserve besides, for browsers that were
 * signed in to a confirmed account before (auth/known-device.ts). Telling the moderators that reports are waiting
 * (issues-mail.ts) has a share as well, so that strangers' reports never use up what belongs to somebody's account.
 */
export const MAILS = {
  all: 448,
  code: { all: 180, unsure: 60, known: 40 },
  reset: { all: 80, unsure: 30, known: 40 },
  note: { all: 60, unsure: 30 },
  reports: { all: 48 },
} as const;
/** To one account in a day. */
export const PER_ACCOUNT = { code: 30, reset: 30, note: 5, notes: 6, noteToUnsure: 1, reports: 24 } as const;
/** Between two of them to one moderator. */
const REPORTS_APART = 60 * 60_000;
/** Of each kind out of the reserve in a day, for one known device and for all of an account's. */
export const PER_DEVICE = 2;
export const RESERVE_PER_ACCOUNT = 4;

export interface Recipient {
  id: string;
  emailConfirmedAt: number | null;
  /** Here since before addresses were confirmed: for what they ask for themselves they count as if theirs was. */
  older: number;
}
export interface Asking {
  /** Which known device of the account's asks (deviceOf). */
  device?: string | null;
  /** Its connection has asked for as many as one may: only the reserve is left. */
  crowded?: boolean;
}

let saidAt = 0;

/**
 * Whether this mail may go out, and counts it. Kept in the database, as every update restarts the server, and asked and
 * counted in one statement, so that a hundred at the same moment aren't more either. `kind`: "reset", "code", "reports", or which note.
 */
export async function mayMail(kind: string, to: Recipient, { device = null, crowded = false }: Asking = {}): Promise<boolean> {
  const now = Date.now();
  const since = now - DAY;
  const asked = kind === "reset" || kind === "code" ? kind : null;
  const unsure = to.emailConfirmedAt === null && !(asked && to.older) ? 1 : 0;
  const db = await getDb();
  await db.delete(sentMails).where(lt(sentMails.at, since));

  const count = (which: SQL) => sql`(SELECT count(*) FROM sent_mails WHERE at > ${since} AND ${which})`;
  const under = (most: number, which: SQL) => sql`${count(which)} < ${most}`;
  const send = async (from: string | null, limits: SQL[]) => {
    const made = await db.all<{ id: string }>(
      sql`INSERT INTO sent_mails (id, kind, user_id, unsure, device, at) SELECT ${randomUUID()}, ${kind}, ${to.id}, ${unsure}, ${from}, ${now} WHERE ${sql.join([under(MAILS.all, sql`1`), ...limits], sql` AND `)} RETURNING id`,
    );
    return made.length > 0;
  };

  if (kind === "reports") {
    const mine = sql`kind = 'reports' AND user_id = ${to.id}`;
    return send(null, [under(MAILS.reports.all, sql`kind = 'reports'`), under(PER_ACCOUNT.reports, mine), under(1, sql`${mine} AND at > ${now - REPORTS_APART}`)]);
  }

  const share = MAILS[asked ?? "note"];
  const alike = asked ? sql`kind = ${asked} AND device IS NULL` : sql`kind NOT IN ('code', 'reset', 'reports')`;
  const free = [under(share.all, alike), ...(unsure ? [under(share.unsure, sql`${alike} AND unsure = 1`)] : [])];
  const mine = asked ? PER_ACCOUNT[asked] : unsure ? PER_ACCOUNT.noteToUnsure : PER_ACCOUNT.note;
  const own = [under(mine, sql`kind = ${kind} AND user_id = ${to.id} AND device IS NULL`), ...(asked ? [] : [under(PER_ACCOUNT.notes, sql`${alike} AND user_id = ${to.id}`)])];
  if (!crowded && (await send(null, [...free, ...own]))) return true;
  if (asked && device && !unsure && (await send(device, [under(RESERVE_PER_ACCOUNT, sql`kind = ${asked} AND device IS NOT NULL AND user_id = ${to.id}`), under(MAILS[asked].known, sql`kind = ${asked} AND device IS NOT NULL`), under(PER_DEVICE, sql`kind = ${asked} AND device = ${device}`)]))) return true;

  if (!crowded && now - saidAt > 60 * 60_000) {
    const [room] = await db.all<{ free: number }>(sql`SELECT (${sql.join(free, sql` AND `)}) AS free`);
    if (!room?.free) {
      saidAt = now;
      console.error(`[mail] a share of the day's mails is used up (${kind}${unsure ? ", addresses nobody confirmed" : ""}): only what's kept for known devices goes out until some of it is a day old`);
    }
  }
  return false;
}
