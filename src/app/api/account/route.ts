import { and, eq, inArray, or } from "drizzle-orm";
import { waysIn } from "@/lib/auth/identities";
import { itsYou } from "@/lib/auth/its-you";
import { passkeysHere } from "@/lib/auth/passkeys";
import { destroySession, getSessionUser } from "@/lib/auth/session";
import { deleteAccountSchema, firstIssue, profileSchema } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { automodHolds, blocks, chaserPositions, comments, flags, identities, keptNotes, media, passkeys, passwordResets, posts, reportChecks, sessions, signInCodes, spotterWarnings, userRoles, users, userSettings, verifications } from "@/lib/db/schema";
import { replaceProfileHolds, reviewProfile } from "@/lib/server/automod";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, suspended, tooMany, unauthorized, unlessBusy } from "@/lib/server/guard";
import { notesOf } from "@/lib/server/owner-mail";
import { rateLimit } from "@/lib/server/rate-limit";

const noStore = { "Cache-Control": "no-store" };

/** Update display name and bio. */
export async function PATCH(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const user = await getSessionUser({ refresh: true });
  if (!user) return unauthorized();
  const blocked = suspended(user);
  if (blocked) return blocked;
  const rl = await rateLimit(`profile:${user.id}`, 20, 10 * 60_000);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const json = await readJson(req);
  if (json instanceof Response) return json;
  const parsed = profileSchema.safeParse(json);
  if (!parsed.success) return Response.json({ error: firstIssue(parsed.error) }, { status: 400, headers: noStore });
  const { displayName, bio } = parsed.data;
  const checked = await reviewProfile({ username: user.username, names: [displayName], bio });
  if (checked.refused) return Response.json({ error: checked.refused, reason: checked.reason }, { status: 400, headers: noStore });
  const db = await getDb();
  await db
    .update(users)
    .set({ displayName, bio: bio ? bio : null })
    .where(eq(users.id, user.id));
  await replaceProfileHolds(user.id, user.moderator ? [] : checked.holds);
  return Response.json({ ok: true }, { headers: noStore });
}

/** Read the signed-in user's editable profile. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const db = await getDb();
  const [[row], ways, notes] = await Promise.all([db.select({ displayName: users.displayName, bio: users.bio, email: users.email }).from(users).where(eq(users.id, user.id)), waysIn(user.id), notesOf(user.id)]);
  // Shown where they work, like the button.
  if (!(await passkeysHere())) ways.passkeys = [];
  return Response.json({ ...row, ways, notes, username: user.username, avatarUrl: user.avatarUrl }, { headers: noStore });
}

/** Delete the account and everything it posted. Needs the password, or without one a sign-in just now and the username. */
export const DELETE = unlessBusy(async (req) => {
  if (!sameOrigin(req)) return forbidden();
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const rl = await rateLimit(`delete-account:${user.id}`, 5, 15 * 60_000);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const json = await readJson(req);
  if (json instanceof Response) return json;
  const parsed = deleteAccountSchema.safeParse(json);
  if (!parsed.success) return Response.json({ error: firstIssue(parsed.error) }, { status: 400, headers: noStore });

  const db = await getDb();
  const proof = await itsYou(user.id, parsed.data.password, "That password isn't right");
  if ("no" in proof) return Response.json(proof.no, { status: 400, headers: noStore });
  // Without a password to type, one press must not be enough.
  if (!(await waysIn(user.id)).password && parsed.data.username?.trim().replace(/^@/, "").toLowerCase() !== user.username.toLowerCase())
    return Response.json({ error: "Type your username to confirm" }, { status: 400, headers: noStore });

  // Explicit cascade: libSQL's pool doesn't guarantee PRAGMA foreign_keys.
  const own = (await db.select({ id: posts.id }).from(posts).where(eq(posts.userId, user.id))).map((p) => p.id);
  const onOwnPosts = own.length ? [inArray(verifications.postId, own)] : [];
  const commentsOnOwn = own.length ? [inArray(comments.postId, own)] : [];
  const ownComments = (await db.select({ id: comments.id }).from(comments).where(or(eq(comments.userId, user.id), ...commentsOnOwn))).map((c) => c.id);
  const flagged = [eq(flags.reporterId, user.id), and(eq(flags.targetType, "user"), eq(flags.targetId, user.id))];
  if (own.length) flagged.push(and(eq(flags.targetType, "post"), inArray(flags.targetId, own)));
  if (ownComments.length) flagged.push(and(eq(flags.targetType, "comment"), inArray(flags.targetId, ownComments)));
  await db.batch([
    db.delete(flags).where(or(...flagged)),
    db.delete(automodHolds).where(or(eq(automodHolds.userId, user.id), ...(ownComments.length ? [and(eq(automodHolds.targetType, "comment"), inArray(automodHolds.targetId, ownComments))] : []))),
    db.delete(blocks).where(or(eq(blocks.blockerId, user.id), eq(blocks.blockedId, user.id))),
    db.delete(verifications).where(or(eq(verifications.userId, user.id), ...onOwnPosts)),
    db.delete(comments).where(or(eq(comments.userId, user.id), ...commentsOnOwn)),
    db.delete(reportChecks).where(inArray(reportChecks.postId, own.length ? own : [""])),
    db.delete(posts).where(eq(posts.userId, user.id)),
    db.delete(media).where(eq(media.userId, user.id)),
    db.delete(identities).where(eq(identities.userId, user.id)),
    db.delete(passwordResets).where(eq(passwordResets.userId, user.id)),
    db.delete(passkeys).where(eq(passkeys.userId, user.id)),
    db.delete(keptNotes).where(eq(keptNotes.userId, user.id)),
    db.delete(signInCodes).where(eq(signInCodes.userId, user.id)),
    db.delete(chaserPositions).where(eq(chaserPositions.userId, user.id)),
    db.delete(userSettings).where(eq(userSettings.userId, user.id)),
    db.delete(spotterWarnings).where(eq(spotterWarnings.userId, user.id)),
    db.delete(sessions).where(eq(sessions.userId, user.id)),
    db.delete(userRoles).where(eq(userRoles.userId, user.id)),
    db.delete(users).where(eq(users.id, user.id)),
  ]);
  await destroySession();
  return Response.json({ ok: true }, { headers: noStore });
});
