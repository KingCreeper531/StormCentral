import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import type { ActivityItem, CommentDto, ConditionsSnapshot, FeedResponse, PostDto } from "../community";
import { avatarUrl, MAX_VIEW_POSTS } from "../community";
import { conditionsSchema } from "../community-schemas";
import { isDeveloper } from "../auth/session";
import { grantedTrusted, isTrusted } from "./roles-repo";
import { getDb } from "../db/client";
import { automodHolds, comments, flags, media, posts, reportChecks, users, verifications } from "../db/schema";
import { haversineKm, type BBox, type LatLon } from "../geo";
import { NWS_BONUS, parseNwsRef } from "../nws-match";
import { needsCaution, parseCheck, UNCONFIRMED_FOR_MS } from "../report-check";
import { holdRow, NEW_ACCOUNT_MS, openHolds, quoted, type Hold } from "./automod";

export const PAGE = 20;

/**
 * Reputation = confirmations received across a user's reports, plus NWS_BONUS
 * for each report the NWS confirmed. Written against the outer query's `users`
 * table by name: Drizzle leaves columns unqualified in single-table selects
 * (the profile), where `id` would bind to the subquery's posts.
 */
export const reputationSql = sql<number>`(
  (SELECT COUNT(*) FROM verifications v JOIN posts p2 ON p2.id = v.post_id WHERE p2.user_id = "users"."id")
  + ${sql.raw(String(NWS_BONUS))} * (SELECT COUNT(*) FROM posts p3 WHERE p3.user_id = "users"."id" AND p3.nws_confirmed_at IS NOT NULL)
)`;

/** No block between the viewer and the user in `userCol`, in either direction. */
export function notBlocked(viewerId: string | null, userCol: SQL | typeof posts.userId | typeof comments.userId): SQL | undefined {
  if (!viewerId) return undefined;
  return sql`NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = ${userCol}) OR (b.blocker_id = ${userCol} AND b.blocked_id = ${viewerId}))`;
}

/**
 * What others may see: content that isn't hidden for review, from accounts
 * that aren't suspended. Authors always see their own.
 */
function visible(viewerId: string | null, hidden: typeof posts.hidden | typeof comments.hidden, userId: typeof posts.userId | typeof comments.userId, now: number) {
  const shown = and(eq(hidden, 0), or(isNull(users.suspendedUntil), lte(users.suspendedUntil, now)));
  return viewerId ? or(eq(userId, viewerId), shown) : shown;
}

export type FeedQuery =
  | { sort: "latest"; cursor?: string | null }
  | { sort: "nearby"; origin: LatLon; radiusKm: number; cursor?: string | null }
  | { sort: "top"; hours: number }
  | { sort: "bbox"; bbox: BBox; hours: number; limit?: number }
  | { sort: "user"; username: string; cursor?: string | null };

function decodeCursor(cursor: string | null | undefined) {
  if (!cursor) return null;
  const [t, id] = cursor.split("_");
  const createdAt = Number(t);
  return Number.isFinite(createdAt) && id ? { createdAt, id } : null;
}

export const cursorAfter = (p: { createdAt: number; id: string }) => `${p.createdAt}_${p.id}`;

type Nearby = { origin: LatLon; radiusKm: number };

/** The box a nearby search looks in; `within` then leaves only its circle. */
export function boxOf({ origin, radiusKm }: Nearby): BBox {
  const dLat = radiusKm / 111;
  const dLon = radiusKm / (111 * Math.max(0.1, Math.cos((origin.lat * Math.PI) / 180)));
  return { west: origin.lon - dLon, south: origin.lat - dLat, east: origin.lon + dLon, north: origin.lat + dLat };
}

export const within = (list: PostDto[], { origin, radiusKm }: Nearby): PostDto[] =>
  list.map((p) => ({ ...p, distanceKm: haversineKm(origin, p) })).filter((p) => p.distanceKm <= radiusKm);

export async function listPosts(q: FeedQuery, viewerId: string | null, moderator = false): Promise<FeedResponse> {
  const db = await getDb();
  const now = Date.now();
  // Moderators reviewing a suspended account's profile see its reports (still not ones hidden for review).
  const shown = moderator && q.sort === "user" ? eq(posts.hidden, 0) : visible(viewerId, posts.hidden, posts.userId, now);
  const where: (SQL | undefined)[] = [shown, notBlocked(viewerId, posts.userId)];
  let limit = PAGE;

  if ("cursor" in q) {
    const c = decodeCursor(q.cursor);
    if (c) where.push(or(lt(posts.createdAt, c.createdAt), and(eq(posts.createdAt, c.createdAt), lt(posts.id, c.id))));
  }
  if (q.sort === "nearby") {
    const near = boxOf(q);
    where.push(gte(posts.lat, near.south), lte(posts.lat, near.north), gte(posts.lon, near.west), lte(posts.lon, near.east));
  }
  if (q.sort === "top" || q.sort === "bbox") where.push(gte(posts.createdAt, Date.now() - q.hours * 3_600_000));
  if (q.sort === "bbox") {
    where.push(gte(posts.lat, q.bbox.south), lte(posts.lat, q.bbox.north), gte(posts.lon, q.bbox.west), lte(posts.lon, q.bbox.east));
    limit = q.limit ?? MAX_VIEW_POSTS;
  }
  if (q.sort === "user") where.push(eq(users.username, q.username));

  const verifyCount = sql<number>`(SELECT COUNT(*) FROM verifications v WHERE v.post_id = ${posts.id})`;
  // By somebody whose account is neither new nor suspended: a throwaway one's word takes no warning off an alert.
  const confirmedSql = sql<number>`EXISTS (SELECT 1 FROM verifications v JOIN users vu ON vu.id = v.user_id
    WHERE v.post_id = ${posts.id} AND vu.created_at <= ${now - NEW_ACCOUNT_MS} AND (vu.suspended_until IS NULL OR vu.suspended_until <= ${now}))`;
  // Counts only the comments this viewer would see.
  const commentCount = sql<number>`(SELECT COUNT(*) FROM comments c JOIN users cu ON cu.id = c.user_id WHERE c.post_id = ${posts.id}
    AND (c.user_id = ${viewerId ?? ""} OR (c.hidden = 0 AND (cu.suspended_until IS NULL OR cu.suspended_until <= ${now})))
    ${viewerId ? sql`AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = c.user_id) OR (b.blocker_id = c.user_id AND b.blocked_id = ${viewerId}))` : sql``})`;

  const rows = await db
    .select({
      post: posts,
      username: users.username,
      displayName: users.displayName,
      avatarHue: users.avatarHue,
      avatarMediaId: users.avatarMediaId,
      reputation: reputationSql,
      verifications: verifyCount,
      comments: commentCount,
      mediaWidth: media.width,
      mediaHeight: media.height,
      checkLevel: reportChecks.level,
      checkReasons: reportChecks.reasons,
      confirmed: confirmedSql,
    })
    .from(posts)
    .innerJoin(users, eq(posts.userId, users.id))
    .leftJoin(media, eq(posts.mediaId, media.id))
    .leftJoin(reportChecks, eq(reportChecks.postId, posts.id))
    .where(and(...where))
    .orderBy(...(q.sort === "top" ? [desc(verifyCount), desc(posts.createdAt)] : [desc(posts.createdAt), desc(posts.id)]))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const ids = page.map((r) => r.post.id);
  const mine = viewerId && ids.length
    ? new Set(
        (
          await db
            .select({ postId: verifications.postId })
            .from(verifications)
            .where(and(eq(verifications.userId, viewerId), inArray(verifications.postId, ids)))
        ).map((r) => r.postId),
      )
    : new Set<string>();

  const held = await openHolds(
    "post",
    page.filter((r) => r.post.userId === viewerId && r.post.hidden !== 0).map((r) => r.post.id),
  );
  const trusted = await grantedTrusted();
  let out: PostDto[] = page.map((r) => ({
    id: r.post.id,
    body: r.post.body,
    category: r.post.category as PostDto["category"],
    severity: r.post.severity,
    lat: r.post.lat,
    lon: r.post.lon,
    place: r.post.place,
    createdAt: r.post.createdAt,
    image: r.post.mediaId ? { url: `/api/media/${r.post.mediaId}`, width: r.mediaWidth, height: r.mediaHeight } : null,
    conditions: parseConditions(r.post.conditions),
    author: {
      username: r.username,
      displayName: r.displayName,
      avatarHue: r.avatarHue,
      avatarUrl: avatarUrl(r.avatarMediaId),
      reputation: Number(r.reputation),
      developer: isDeveloper(r.username),
      trusted: isTrusted(r.username, trusted),
    },
    verifications: Number(r.verifications),
    comments: Number(r.comments),
    viewerVerified: mine.has(r.post.id),
    isOwn: viewerId === r.post.userId,
    hidden: r.post.hidden !== 0,
    held: held.get(r.post.id)?.reason,
    heldFor: quoted(held.get(r.post.id)),
    nws: parseNwsRef(r.post.nwsReport),
    check: checkOf(r, now),
    unconfirmed: needsCaution({ category: r.post.category, body: r.post.body, confirmed: !!r.post.nwsReport || !!Number(r.confirmed), check: parseCheck(r.checkLevel, r.checkReasons) }) || undefined,
  }));

  if (q.sort === "nearby") out = within(out, q);
  const last = page.at(-1);
  const hasMore = rows.length > limit && q.sort !== "top" && q.sort !== "bbox";
  return { posts: out, nextCursor: hasMore && last ? cursorAfter(last.post) : null };
}

/** What the info checker found, for the card: nothing beside the NWS's own word, and "not confirmed yet" is over after a day. */
function checkOf(r: { post: { createdAt: number; nwsReport: string | null }; checkLevel: string | null; checkReasons: string | null }, now: number): PostDto["check"] {
  const check = r.post.nwsReport ? null : parseCheck(r.checkLevel, r.checkReasons);
  return check && (check.level !== "unconfirmed" || now - r.post.createdAt < UNCONFIRMED_FOR_MS) ? check : undefined;
}

function parseConditions(json: string | null): ConditionsSnapshot | null {
  if (!json) return null;
  try {
    const r = conditionsSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Where a report is stored and shown: ~1.1 km by default to protect home locations, ~110 m when the spotter opts in. */
export function storedPosition(lat: number, lon: number, precise?: boolean): LatLon {
  const digits = precise ? 3 : 2;
  const round = (v: number) => Math.round(v * 10 ** digits) / 10 ** digits;
  return { lat: round(lat), lon: round(lon) };
}

export async function createPost(input: {
  userId: string;
  body: string;
  category: string;
  severity: number;
  lat: number;
  lon: number;
  place?: string;
  precise?: boolean;
  conditions: ConditionsSnapshot | null;
  image: { bytes: Uint8Array; mime: string; width: number | null; height: number | null } | null;
  /** The auto mod isn't sure of it: stored out of everyone else's sight, with a place in the moderators' queue. */
  hold?: Hold | null;
  /** The same, but it's up while they look. */
  flag?: Hold | null;
}) {
  const db = await getDb();
  const now = Date.now();
  const id = randomUUID();
  const mediaId = input.image ? randomUUID() : null;
  const at = storedPosition(input.lat, input.lon, input.precise);

  await db.transaction(async (tx) => {
    if (input.image && mediaId) {
      await tx.insert(media).values({
        id: mediaId,
        userId: input.userId,
        mime: input.image.mime,
        width: input.image.width,
        height: input.image.height,
        size: input.image.bytes.byteLength,
        bytes: Buffer.from(input.image.bytes),
        createdAt: now,
      });
    }
    await tx.insert(posts).values({
      id,
      userId: input.userId,
      body: input.body,
      category: input.category,
      severity: input.severity,
      lat: at.lat,
      lon: at.lon,
      place: input.place || null,
      mediaId,
      conditions: input.conditions ? JSON.stringify(input.conditions) : null,
      createdAt: now,
      hidden: input.hold ? 1 : 0,
    });
    const look = input.hold ?? input.flag;
    if (look) await tx.insert(automodHolds).values(holdRow(look, input.userId, "post", id, now));
  });
  return id;
}

export async function getPostOwner(postId: string) {
  const db = await getDb();
  const [row] = await db.select({ userId: posts.userId, mediaId: posts.mediaId }).from(posts).where(eq(posts.id, postId));
  return row ?? null;
}

/**
 * The report's author when the viewer can see the report, by the feeds' rules
 * (moderators also see suspended accounts' reports, as on their profiles);
 * null when it's hidden from them, blocked either way, or gone.
 */
export async function getVisiblePost(postId: string, viewerId: string | null, moderator = false) {
  const db = await getDb();
  const shown = visible(viewerId, posts.hidden, posts.userId, Date.now());
  const [row] = await db
    .select({ userId: posts.userId })
    .from(posts)
    .innerJoin(users, eq(posts.userId, users.id))
    .where(and(eq(posts.id, postId), moderator ? or(shown, eq(posts.hidden, 0)) : shown, notBlocked(viewerId, posts.userId)));
  return row ?? null;
}

/** Explicit cascade (libSQL's connection pool doesn't guarantee PRAGMA foreign_keys). */
export async function deletePost(postId: string, mediaId: string | null) {
  const db = await getDb();
  const commentIds = (await db.select({ id: comments.id }).from(comments).where(eq(comments.postId, postId))).map((c) => c.id);
  const children = [
    db.delete(flags).where(and(eq(flags.targetType, "post"), eq(flags.targetId, postId))),
    db.delete(flags).where(and(eq(flags.targetType, "comment"), inArray(flags.targetId, commentIds.length ? commentIds : [""]))),
    db.delete(automodHolds).where(or(and(eq(automodHolds.targetType, "post"), eq(automodHolds.targetId, postId)), and(eq(automodHolds.targetType, "comment"), inArray(automodHolds.targetId, commentIds.length ? commentIds : [""])))),
    db.delete(verifications).where(eq(verifications.postId, postId)),
    db.delete(reportChecks).where(eq(reportChecks.postId, postId)),
    db.delete(comments).where(eq(comments.postId, postId)),
    db.delete(posts).where(eq(posts.id, postId)),
  ] as const;
  await (mediaId ? db.batch([...children, db.delete(media).where(eq(media.id, mediaId))]) : db.batch(children));
}

export async function toggleVerification(postId: string, userId: string) {
  const db = await getDb();
  const existing = await db
    .select({ postId: verifications.postId })
    .from(verifications)
    .where(and(eq(verifications.postId, postId), eq(verifications.userId, userId)));
  if (existing.length) {
    await db.delete(verifications).where(and(eq(verifications.postId, postId), eq(verifications.userId, userId)));
  } else {
    await db.insert(verifications).values({ postId, userId, createdAt: Date.now() }).onConflictDoNothing();
  }
  const [row] = await db
    .select({ n: sql<number>`COUNT(*)` })
    .from(verifications)
    .where(eq(verifications.postId, postId));
  return { verified: !existing.length, count: Number(row?.n ?? 0) };
}

/**
 * Confirmations and visible comments by other people on `userId`'s reports,
 * and the NWS confirming one, after `since` (epoch ms), newest last, skipping
 * accounts either side blocked. Strictly after: apps pass the newest `at` they
 * were given, which mustn't come back on the next check.
 */
export async function listActivity(userId: string, since: number, limit = 30): Promise<ActivityItem[]> {
  const db = await getDb();
  const now = Date.now();
  const preview = (body: string) => body.replace(/\s+/g, " ").trim().slice(0, 80);
  const shownUser = or(isNull(users.suspendedUntil), lte(users.suspendedUntil, now));
  const [confirms, replies, nws] = await Promise.all([
    db
      .select({ postId: verifications.postId, at: verifications.createdAt, body: posts.body, username: users.username, displayName: users.displayName })
      .from(verifications)
      .innerJoin(posts, eq(posts.id, verifications.postId))
      .innerJoin(users, eq(users.id, verifications.userId))
      .where(and(eq(posts.userId, userId), sql`${verifications.userId} <> ${userId}`, gt(verifications.createdAt, since), shownUser, notBlocked(userId, sql`${verifications.userId}`)))
      .orderBy(desc(verifications.createdAt))
      .limit(limit),
    db
      .select({ id: comments.id, postId: comments.postId, at: comments.createdAt, text: comments.body, body: posts.body, username: users.username, displayName: users.displayName })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .innerJoin(users, eq(users.id, comments.userId))
      .where(and(eq(posts.userId, userId), sql`${comments.userId} <> ${userId}`, gt(comments.createdAt, since), eq(comments.hidden, 0), shownUser, notBlocked(userId, comments.userId)))
      .orderBy(desc(comments.createdAt))
      .limit(limit),
    db
      .select({ postId: posts.id, at: posts.nwsConfirmedAt, body: posts.body })
      .from(posts)
      .where(and(eq(posts.userId, userId), gt(posts.nwsConfirmedAt, since)))
      .orderBy(desc(posts.nwsConfirmedAt))
      .limit(limit),
  ]);
  const items: ActivityItem[] = [
    ...confirms.map((r) => ({
      id: `v:${r.postId}:${r.username}`,
      kind: "confirm" as const,
      at: r.at,
      postId: r.postId,
      postPreview: preview(r.body),
      actor: { username: r.username, displayName: r.displayName },
      text: null,
    })),
    ...replies.map((r) => ({
      id: `c:${r.id}`,
      kind: "comment" as const,
      at: r.at,
      postId: r.postId,
      postPreview: preview(r.body),
      actor: { username: r.username, displayName: r.displayName },
      text: r.text.slice(0, 300),
    })),
    ...nws.map((r) => ({
      id: `n:${r.postId}`,
      kind: "nws" as const,
      at: r.at ?? 0,
      postId: r.postId,
      postPreview: preview(r.body),
      actor: { username: "", displayName: "National Weather Service" },
      text: null,
    })),
  ];
  return items.sort((a, b) => a.at - b.at).slice(-limit);
}

/** A thread's newest 200 comments, oldest first. */
export async function listComments(postId: string, viewerId: string | null): Promise<CommentDto[]> {
  const db = await getDb();
  const rows = await db
    .select({ c: comments, username: users.username, displayName: users.displayName, avatarHue: users.avatarHue, avatarMediaId: users.avatarMediaId })
    .from(comments)
    .innerJoin(users, eq(comments.userId, users.id))
    .where(and(eq(comments.postId, postId), visible(viewerId, comments.hidden, comments.userId, Date.now()), notBlocked(viewerId, comments.userId)))
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(200);
  const held = await openHolds(
    "comment",
    rows.filter((r) => r.c.userId === viewerId && r.c.hidden !== 0).map((r) => r.c.id),
  );
  const trusted = await grantedTrusted();
  return rows.reverse().map((r) => ({
    id: r.c.id,
    body: r.c.body,
    createdAt: r.c.createdAt,
    author: {
      username: r.username,
      displayName: r.displayName,
      avatarHue: r.avatarHue,
      avatarUrl: avatarUrl(r.avatarMediaId),
      developer: isDeveloper(r.username),
      trusted: isTrusted(r.username, trusted),
    },
    isOwn: r.c.userId === viewerId,
    hidden: r.c.hidden !== 0,
    held: held.get(r.c.id)?.reason,
    heldFor: quoted(held.get(r.c.id)),
  }));
}

/** `hold`: out of sight until a moderator lets it through. `flag`: up, and they look at it. */
export async function addComment(postId: string, userId: string, body: string, { hold, flag }: { hold?: Hold | null; flag?: Hold | null } = {}) {
  const db = await getDb();
  const id = randomUUID();
  const now = Date.now();
  const insert = db.insert(comments).values({ id, postId, userId, body, createdAt: now, hidden: hold ? 1 : 0 });
  const look = hold ?? flag;
  await (look ? db.batch([insert, db.insert(automodHolds).values(holdRow(look, userId, "comment", id, now))]) : insert);
  return id;
}

export async function getComment(id: string) {
  const db = await getDb();
  const [row] = await db.select({ userId: comments.userId, postId: comments.postId }).from(comments).where(eq(comments.id, id));
  return row ?? null;
}

export async function deleteComment(id: string) {
  const db = await getDb();
  await db.batch([
    db.delete(flags).where(and(eq(flags.targetType, "comment"), eq(flags.targetId, id))),
    db.delete(automodHolds).where(and(eq(automodHolds.targetType, "comment"), eq(automodHolds.targetId, id))),
    db.delete(comments).where(eq(comments.id, id)),
  ]);
}

export async function getMedia(id: string) {
  const db = await getDb();
  const [row] = await db.select({ mime: media.mime, bytes: media.bytes }).from(media).where(eq(media.id, id));
  return row ?? null;
}

export async function getProfile(username: string) {
  const db = await getDb();
  const [row] = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarHue: users.avatarHue,
      avatarMediaId: users.avatarMediaId,
      bio: users.bio,
      createdAt: users.createdAt,
      suspendedUntil: users.suspendedUntil,
      reputation: reputationSql,
      posts: sql<number>`(SELECT COUNT(*) FROM posts p WHERE p.user_id = "users"."id")`,
      nwsConfirmed: sql<number>`(SELECT COUNT(*) FROM posts p WHERE p.user_id = "users"."id" AND p.nws_confirmed_at IS NOT NULL)`,
    })
    .from(users)
    .where(eq(users.username, username));
  if (!row) return null;
  // An expired suspension reads as none.
  const suspendedUntil = row.suspendedUntil != null && row.suspendedUntil > Date.now() ? row.suspendedUntil : null;
  return {
    ...row,
    suspendedUntil,
    avatarUrl: avatarUrl(row.avatarMediaId),
    reputation: Number(row.reputation),
    posts: Number(row.posts),
    nwsConfirmed: Number(row.nwsConfirmed),
    developer: isDeveloper(row.username),
    trusted: isTrusted(row.username, await grantedTrusted()),
  };
}
