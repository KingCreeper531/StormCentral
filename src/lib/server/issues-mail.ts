import "server-only";
import { sql } from "drizzle-orm";
import { isModerator } from "../auth/session";
import { getDb } from "../db/client";
import { users } from "../db/schema";
import type { NewIssue } from "../issues";
import { mayMail } from "./mail-share";
import { mailConfigured, mailError, sendMail } from "./mailer";

const html = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A stranger wrote it: mail programs make links out of addresses, so there's a space in each. */
const noLinks = (s: string) => s.replace(/https?:\/\//gi, "").replace(/([\w-])\.(?=[a-z]{2,})/gi, "$1. ").replace(/@/g, " at ");
const one = (s: string) => noLinks(s).replace(/\s+/g, " ").trim();

/**
 * Tells the moderators named in MODERATORS about a wrong or missing warning, or a security hole, at their accounts' confirmed
 * addresses. A few a day for each (mail-share.ts): more wait on the moderation page. Of a hole only that there is one.
 */
export async function mailModerators(v: Pick<NewIssue, "kind" | "body" | "place" | "happened">): Promise<number> {
  if (!mailConfigured()) return 0;
  const names = (process.env.MODERATORS ?? "").split(",").map((n) => n.trim().toLowerCase()).filter(Boolean);
  if (!names.length) return 0;
  const db = await getDb();
  const people = await db
    .select({ id: users.id, email: users.email, username: users.username, emailConfirmedAt: users.emailConfirmedAt, older: users.older })
    .from(users)
    .where(sql`lower(${users.username}) IN (${sql.join(names.map((n) => sql`${n}`), sql`, `)})`)
    .limit(10);
  const site = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  const warning = v.kind === "warning";
  const lines = warning
    ? ["Somebody reports a wrong or missing warning.", `Where: ${one(v.place ?? "not said")}`, `When: ${one(v.happened ?? "not said")}`, `What: ${one(v.body).slice(0, 600)}`, "Nobody has checked this yet."]
    : ["Somebody reports a security problem. What it is isn't in this mail."];
  const link = site ? `${site}/moderation` : null;
  let sent = 0;
  for (const p of people) {
    if (!isModerator(p.username) || (!p.emailConfirmedAt && !p.older)) continue;
    if (!(await mayMail(warning ? "issue-warning" : "issue-security", p))) continue;
    try {
      await sendMail({
        to: p.email,
        subject: warning ? "A warning was wrong or missing, somebody says" : "A security problem was reported",
        text: `${lines.join("\n\n")}\n\n${link ? `Read and answer it:\n${link}\n` : ""}`,
        html: `${lines.map((l) => `<p>${html(l)}</p>`).join("")}${link ? `<p>Read and answer it:<br><a href="${html(link)}">${html(link)}</a></p>` : ""}`,
      });
      sent++;
    } catch (err) {
      console.error("[issues] mail not sent:", mailError(err));
    }
  }
  return sent;
}
