import "server-only";
import { randomUUID } from "node:crypto";
import { lt, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db/client";
import { sentMails } from "../db/schema";

const DAY = 24 * 60 * 60_000;

/**
 * Our mail goes out through one ordinary mailbox (Gmail's lets 500 a day through). Past that nobody gets a link for a new
 * password. So each kind has a share the others can't use up, and of each only a part is for accounts whose address nobody
 * confirmed: anybody can make those by the dozen. Codes and links have a reserve besides, for browsers that were signed in
 * to the account before (auth/known-device.ts): a stranger can't make one of those. Nor do accounts nobody
 * confirmed get any of it, as their makers' browsers are known too.
 */
export const MAILS = {
  all: 400,
  code: { all: 180, unsure: 60, known: 40 },
  reset: { all: 80, unsure: 30, known: 40 },
  note: { all: 60, unsure: 30 },
} as const;
/** To one account in a day, whoever asks: nobody can flood a mailbox, and five tries at each code are no way to guess one. */
export const PER_ACCOUNT = { code: 30, reset: 30, note: 5, notes: 6, noteToUnsure: 1 } as const;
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
 * counted in one statement, so that a hundred at the same moment aren't more either. `kind`: "reset", "code", or which note.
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

  const share = MAILS[asked ?? "note"];
  const alike = asked ? sql`kind = ${asked} AND device IS NULL` : sql`kind NOT IN ('code', 'reset')`;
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
