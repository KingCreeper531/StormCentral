import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, or } from "drizzle-orm";
import { judgeHistory, LOOK_BACK_MS, type PastPost } from "../automod/history";
import { isModReason, REFUSED, REFUSED_BIO, REFUSED_NAME, type ModReason } from "../automod/reasons";
import { judge } from "../automod/rules";
import { fingerprint } from "../automod/text";
import type { Category, FlagTarget } from "../community";
import { getDb } from "../db/client";
import { automodHolds, comments, posts, users } from "../db/schema";
import { parseStream } from "../chasers";

/**
 * The auto mod's place on the server: reads what someone is about to post by the rules in lib/automod, next to their
 * last hour, and says whether it goes up, waits for a moderator or is sent back. Everything stays on this server. It
 * never suspends, deletes or touches a rank, and when it can't read the past it goes by the words alone.
 */

const DAY = 86_400_000;
/** Accounts younger than this are looked at harder: that's what throwaway ones are. */
export const NEW_ACCOUNT_MS = DAY;

/** Something for the moderators to look at, and what remembers it once they let it through. */
export interface Hold {
  reason: ModReason;
  found: string | null;
  print: string;
}

export interface Review {
  /** Why it isn't posted, in words for its writer; null when it is. */
  refused: string | null;
  /** Set when it is stored out of sight until a moderator lets it through. */
  hold: Hold | null;
  reason: ModReason | null;
  /** What to store: as written, or without someone's number or address. */
  text: string;
  removed: "contact" | "address" | null;
  danger: boolean;
}

interface Past {
  newAccount: boolean;
  recent: PastPost[];
  /** "reason" for this same text, "flood" for this account: let through by a moderator before. */
  kept: Set<string>;
}

const NOTHING: Past = { newAccount: false, recent: [], kept: new Set() };

/** The writer's last hour and what moderators let through before, in one trip to the database. */
async function pastOf(userId: string, type: "post" | "comment", print: string, now: number): Promise<Past> {
  const db = await getDb();
  const since = now - LOOK_BACK_MS;
  const table = type === "post" ? posts : comments;
  const [account, kept, recent] = await db.batch([
    db.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, userId)),
    db
      .select({ reason: automodHolds.reason, print: automodHolds.print })
      .from(automodHolds)
      .where(and(eq(automodHolds.status, "kept"), or(eq(automodHolds.print, print), and(eq(automodHolds.userId, userId), eq(automodHolds.reason, "flood"), gt(automodHolds.resolvedAt, now - DAY))))),
    db
      .select({
        text: table.body,
        at: table.createdAt,
        ...(type === "post" ? { category: posts.category, lat: posts.lat, lon: posts.lon } : {}),
      })
      .from(table)
      .where(and(eq(table.userId, userId), gt(table.createdAt, since)))
      .limit(60),
  ]);
  return { newAccount: now - (account[0]?.createdAt ?? 0) < NEW_ACCOUNT_MS, recent: recent as PastPost[], kept: new Set(kept.map((k) => k.reason)) };
}

/** A report or comment, before it is stored. A moderator's own never waits: they are who it would wait for. */
export async function review(
  user: { id: string; moderator: boolean },
  draft: { type: "post"; body: string; category: Category; lat: number; lon: number } | { type: "comment"; body: string },
  now = Date.now(),
): Promise<Review> {
  const print = fingerprint(draft.body);
  const past = await pastOf(user.id, draft.type, print, now).catch((err) => {
    console.error("automod: the past couldn't be read", err);
    return NOTHING;
  });
  const isReport = draft.type === "post";
  const v = judge({ text: draft.body, kind: isReport ? "report" : "comment", category: isReport ? draft.category : undefined, newAccount: past.newAccount });
  const seen = judgeHistory({ text: draft.body, at: now, ...(isReport ? { category: draft.category, lat: draft.lat, lon: draft.lon } : {}) }, past.recent, past.newAccount);
  const byWords = v.action !== "post" && v.reason && !past.kept.has(v.reason) ? { action: v.action, reason: v.reason, found: v.found } : null;
  // Someone in danger may well write the same thing three times, or a lot at once.
  const byPast = seen && !past.kept.has(seen.reason) && !(v.danger && isReport) ? seen : null;
  const hits = [byWords, byPast].filter((h) => h !== null);
  const refused = hits.find((h) => h.action === "refuse");
  const held = refused || user.moderator ? undefined : hits.find((h) => h.action === "hold");
  return {
    refused: refused ? REFUSED[refused.reason] : null,
    hold: held ? { reason: held.reason, found: held.found, print } : null,
    reason: refused?.reason ?? held?.reason ?? null,
    text: v.text,
    removed: v.removed,
    danger: v.danger,
  };
}

export interface ProfileReview {
  refused: string | null;
  reason: ModReason | null;
  /** The profile is saved, and the moderators get to see it. */
  hold: Hold | null;
}

/** A display name, username or bio. Nothing here can wait out of sight, so what isn't certain is saved and looked at. */
export async function reviewProfile(fields: { names?: readonly string[]; bio?: string }): Promise<ProfileReview> {
  let hold: Hold | null = null;
  const read = [...(fields.names ?? []).map((text) => ({ text, kind: "name" as const })), ...(fields.bio ? [{ text: fields.bio, kind: "bio" as const }] : [])];
  const found = read.map((r) => ({ ...r, v: judge(r), print: fingerprint(r.text) })).filter((r) => r.v.action !== "post" && r.v.reason);
  if (!found.length) return { refused: null, reason: null, hold };
  const kept = await letThrough(found.map((f) => f.print)).catch(() => new Set<string>());
  for (const { kind, v, print } of found) {
    const reason = v.reason!;
    if (kept.has(`${print}\n${reason}`)) continue;
    if (v.action === "refuse") return { refused: (kind === "name" ? REFUSED_NAME : REFUSED_BIO)[reason], reason, hold: null };
    hold ??= { reason, found: v.found, print };
  }
  return { refused: null, reason: hold?.reason ?? null, hold };
}

async function letThrough(prints: string[]): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db
    .select({ print: automodHolds.print, reason: automodHolds.reason })
    .from(automodHolds)
    .where(and(eq(automodHolds.status, "kept"), inArray(automodHolds.print, prints)));
  return new Set(rows.map((r) => `${r.print}\n${r.reason}`));
}

/** What's wrong with the name in a chaser's stream link ("youtube.com/@…"), or null. Video and channel codes are random letters and aren't read. */
export function streamProblem(link: string | null | undefined): ModReason | null {
  const handle = parseStream(link)?.handle;
  if (!handle) return null;
  const v = judge({ text: handle.slice(1), kind: "name" });
  return v.action === "post" ? null : v.reason;
}

/** A place name someone else's app sent along, when it's one we'd show. */
export const cleanPlace = (place: string | undefined) => (place && judge({ text: place, kind: "name" }).action === "post" ? place : undefined);

/* ---------- What waits for the moderators ---------- */

export const holdRow = (hold: Hold, userId: string, type: FlagTarget, targetId: string, now = Date.now()) => ({
  id: randomUUID(),
  userId,
  targetType: type,
  targetId,
  reason: hold.reason,
  found: hold.found,
  print: hold.print,
  createdAt: now,
});

/** Puts something in front of the moderators without hiding it: an account's name or bio, or a report that doesn't fit the radar. */
export async function sendToModerators(hold: Hold, userId: string, type: FlagTarget, targetId: string) {
  const db = await getDb();
  const row = holdRow(hold, userId, type, targetId);
  await db
    .insert(automodHolds)
    .values(row)
    .onConflictDoUpdate({
      target: [automodHolds.targetType, automodHolds.targetId, automodHolds.reason],
      set: { found: row.found, print: row.print, status: "open", createdAt: row.createdAt, resolvedAt: null },
      // What a moderator let through stays let through, unless the text is another one.
      setWhere: or(eq(automodHolds.status, "open"), and(eq(automodHolds.targetType, "user"), or(eq(automodHolds.status, "removed"), eq(automodHolds.status, "fixed")))),
    });
}

/** `kept`: a moderator let it through. `removed`: taken down. `fixed`: it isn't so any more (a new bio, a storm that did show up). */
export async function closeHolds(type: FlagTarget, targetId: string, status: "kept" | "removed" | "fixed", reason?: ModReason) {
  const db = await getDb();
  await db
    .update(automodHolds)
    .set({ status, resolvedAt: Date.now() })
    .where(and(eq(automodHolds.targetType, type), eq(automodHolds.targetId, targetId), eq(automodHolds.status, "open"), reason ? eq(automodHolds.reason, reason) : undefined));
}

/** Why each of these waits, for its writer: the oldest open reason. */
export async function openHolds(type: "post" | "comment", ids: string[]): Promise<Map<string, ModReason>> {
  if (!ids.length) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ id: automodHolds.targetId, reason: automodHolds.reason })
    .from(automodHolds)
    .where(and(eq(automodHolds.targetType, type), inArray(automodHolds.targetId, ids), eq(automodHolds.status, "open")))
    .orderBy(automodHolds.createdAt);
  const out = new Map<string, ModReason>();
  for (const r of rows) if (!out.has(r.id) && isModReason(r.reason)) out.set(r.id, r.reason);
  return out;
}
