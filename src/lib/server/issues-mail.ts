import "server-only";
import { sql } from "drizzle-orm";
import { isModerator } from "../auth/session";
import { getDb } from "../db/client";
import { users } from "../db/schema";
import { pruneIssues, told, toTell } from "./issues-repo";
import { mayMail } from "./mail-share";
import { mailConfigured, mailError, sendMail } from "./mailer";
import { reportsState } from "./turnstile";

const many = (n: number, one: string, more: string) => (n === 1 ? one : `${n} ${more}`);

/**
 * Tells the moderators named in MODERATORS that reports of wrong or missing warnings, or of security problems, are waiting: how
 * many, and where to read them, at their accounts' confirmed addresses. Never what a stranger wrote. One mail an hour at most
 * (mail-share.ts). What no mail has told of yet, because one had just gone out or the mailbox didn't answer, is told by the next
 * look (issueChores). Returns how many mails went out.
 */
export async function tellModerators(now = Date.now()): Promise<number> {
  if (!mailConfigured()) return 0;
  const names = (process.env.MODERATORS ?? "").split(",").map((n) => n.trim().toLowerCase()).filter(Boolean);
  if (!names.length) return 0;
  const { warnings, holes, untold } = await toTell();
  if (!untold.reports.length && !untold.answers.length) return 0;
  const db = await getDb();
  const people = await db
    .select({ id: users.id, email: users.email, username: users.username, emailConfirmedAt: users.emailConfirmedAt, older: users.older, suspendedUntil: users.suspendedUntil, pausedAt: users.pausedAt })
    .from(users)
    .where(sql`lower(${users.username}) IN (${sql.join(names.map((n) => sql`${n}`), sql`, `)})`)
    .limit(10);
  const site = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  const lines = [
    warnings > 0 && `${many(warnings, "A report", "reports")} about a wrong or missing warning ${warnings === 1 ? "is" : "are"} waiting.`,
    holes > 0 && `${many(holes, "A report", "reports")} about a security problem ${holes === 1 ? "is" : "are"} waiting.`,
    "Nobody has checked this yet.",
  ].filter((l) => l !== false);
  const link = site && /^https?:\/\/[\w.:-]+$/.test(site) ? `${site}/moderation` : null;
  let sent = 0;
  for (const p of people) {
    if (!isModerator(p.username) || (!p.emailConfirmedAt && !p.older) || p.pausedAt !== null || (p.suspendedUntil ?? 0) > now) continue;
    if (!(await mayMail("reports", p))) continue;
    try {
      await sendMail({
        to: p.email,
        subject: warnings > 0 ? "Reports about a warning are waiting" : "A report about a security problem is waiting",
        text: `${lines.join("\n\n")}\n\n${link ? `Read and answer:\n${link}\n` : ""}`,
        html: `${lines.map((l) => `<p>${l}</p>`).join("")}${link ? `<p>Read and answer:<br><a href="${link}">${link}</a></p>` : ""}`,
      });
      sent++;
    } catch (err) {
      console.error("[issues] mail not sent:", mailError(err));
    }
  }
  if (sent) await told(untold, now);
  return sent;
}

const EVERY = 10 * 60_000;
let lookedAt = 0;
/** What has to happen also on a day when nobody writes: mails that are still owed, and deleting what isn't kept (once an hour). Asked for at /api/health. */
export async function issueChores(now = Date.now()): Promise<void> {
  if (now - lookedAt < EVERY) return;
  lookedAt = now;
  await pruneIssues(now).catch(() => {});
  if (reportsState() === "open") await tellModerators(now).catch((err: unknown) => console.error("[issues] nobody told by mail:", err instanceof Error ? err.name : "error"));
}
