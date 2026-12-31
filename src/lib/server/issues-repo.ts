import "server-only";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db/client";
import { issueAnswers, issuePictures, issues } from "../db/schema";
import { judge } from "../automod/rules";
import { ISSUE_KINDS, MAX_ANSWERS, PRIVATE_KINDS, QUEUE_OF_A_KIND, titleOf, type IssueAction, type IssueDto, type IssueKind, type IssueQueueDto, type IssueRow, type IssueState, type MyIssueDto, type NewIssue } from "../issues";
import { LruCache } from "../lru";

const DAY = 86_400_000;
/**
 * Kept this long: refused ones; pictures, after it was done; what isn't public (never let through, or hidden again), and what only
 * we may read, after the last change to it.
 */
const KEEP = { refused: 30 * DAY, pictures: 90 * DAY, hidden: 180 * DAY, private: 365 * DAY };
/** All pictures together, in the database beside the reports: at most this many bytes, so that no flood can fill it. */
export const MOST_PICTURE_BYTES = 200 * 1024 * 1024;
/**
 * So many may wait for a first answer. Warnings have room of their own, so that a flood of anything else can't shut them out, and
 * much more of it: text is small. Only the first of them may bring pictures.
 */
export const MOST_WAITING = { warning: 5000, warningPictures: 200, other: 300 };
const LIST = 1000;
const PRIVATE = [...PRIVATE_KINDS];

const fingerprint = (key: string) => createHash("sha256").update(key).digest("hex");
/** Easy to read out; says nothing about how many there are. */
const newId = () => Array.from({ length: 12 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[randomInt(31)]).join("");
const thoughts = (text: string) => judge({ text, kind: "comment", newAccount: true });
const thoughtsOf = (v: NewIssue) => thoughts([v.body, v.expected].filter(Boolean).join("\n"));

/** What was sent, as one number: the text, and the pictures as they came. */
export function sentHash(v: NewIssue, files: readonly Uint8Array[]): string {
  const h = createHash("sha256").update(JSON.stringify([v.kind, v.body, v.expected ?? null, v.place ?? null, v.happened ?? null, v.device ?? null]));
  for (const f of files) h.update(createHash("sha256").update(f).digest());
  return h.digest("hex");
}

export interface Picture {
  bytes: Uint8Array;
  mime: "image/webp";
  width: number | null;
  height: number | null;
}

/** Everybody may read it. The kind is asked again here: a slip somewhere else still shows nothing private. */
const isPublic = and(eq(issues.shown, 1), isNull(issues.refusedAt), notInArray(issues.kind, PRIVATE));

/** Nobody of us has done anything with it yet. */
const untouched = and(isNull(issues.oursAt), eq(issues.shown, 0), eq(issues.state, "open"), isNull(issues.refusedAt));
/** It's our turn: that, or its writer has answered since. */
const waiting = and(isNull(issues.refusedAt), or(untouched, gt(issues.theirsAt, sql`coalesce(${issues.oursAt}, 0)`)));

/** Whether there's room for one more of this kind, and for its pictures. */
export async function roomFor(kind: IssueKind): Promise<{ text: boolean; pictures: boolean }> {
  const db = await getDb();
  const warning = kind === "warning";
  const [row] = await db.select({ n: count() }).from(issues).where(and(untouched, warning ? eq(issues.kind, "warning") : ne(issues.kind, "warning")));
  const n = row?.n ?? 0;
  return warning ? { text: n < MOST_WAITING.warning, pictures: n < MOST_WAITING.warningPictures } : { text: n < MOST_WAITING.other, pictures: true };
}

export async function roomForPictures(): Promise<boolean> {
  const db = await getDb();
  const [row] = await db.select({ n: sql<number>`coalesce(sum(${issuePictures.size}), 0)` }).from(issuePictures);
  return Number(row?.n ?? 0) < MOST_PICTURE_BYTES;
}

export interface Arrived {
  id: string;
  /** Somebody may be in danger: the page says to call for help. */
  danger: boolean;
  /** This very report was there already: the answer to it got lost on the way, and the page sent it once more. */
  again: boolean;
}

/** The report sent with this key before. "other": it has another content, so it isn't this one. */
export async function sentBefore(v: NewIssue, sent: string): Promise<Arrived | { id: string; other: true } | null> {
  const db = await getDb();
  const [row] = await db.select({ id: issues.id, sentHash: issues.sentHash }).from(issues).where(eq(issues.keyHash, fingerprint(v.key)));
  if (!row) return null;
  return row.sentHash === sent ? { id: row.id, danger: thoughtsOf(v).danger, again: true } : { id: row.id, other: true };
}

/** All of it or nothing: a report whose picture can't be saved isn't there either, and can be sent once more. */
export async function createIssue(v: NewIssue, sent: string, pictures: readonly Picture[], now = Date.now()): Promise<Arrived | { id: string; other: true }> {
  const db = await getDb();
  const said = thoughtsOf(v);
  const id = newId();
  try {
    await db.batch([
      db
        .insert(issues)
        .values({ id, kind: v.kind, title: titleOf(v.body), body: v.body, expected: v.expected, place: v.place, happened: v.happened, device: v.device, keyHash: fingerprint(v.key), sentHash: sent, auto: said.reason, createdAt: now, changedAt: now, publicAt: now }),
      ...pictures.map((p) => db.insert(issuePictures).values({ id: randomUUID(), issueId: id, mime: p.mime, width: p.width, height: p.height, size: p.bytes.byteLength, bytes: Buffer.from(p.bytes), createdAt: now })),
    ]);
  } catch (err) {
    // The same one at the same moment was quicker.
    const before = await sentBefore(v, sent);
    if (before) return before;
    throw err;
  }
  return { id, danger: said.danger, again: false };
}

/** What waits for a moderator and has to be known soon: how many there are, and which of them nobody was told of yet. */
export async function toTell(): Promise<{ warnings: number; holes: number; untold: string[] }> {
  const db = await getDb();
  const urgent = and(waiting, inArray(issues.kind, PRIVATE));
  const [counts, untold] = await Promise.all([
    db.select({ kind: issues.kind, n: count() }).from(issues).where(urgent).groupBy(issues.kind),
    db.select({ id: issues.id }).from(issues).where(and(urgent, isNull(issues.toldAt))).orderBy(asc(issues.createdAt)).limit(1000),
  ]);
  const n = (kind: IssueKind) => counts.find((c) => c.kind === kind)?.n ?? 0;
  return { warnings: n("warning"), holes: n("security"), untold: untold.map((u) => u.id) };
}
export async function told(ids: readonly string[], now = Date.now()) {
  const db = await getDb();
  if (ids.length) await db.update(issues).set({ toldAt: now }).where(inArray(issues.id, [...ids]));
}

const row = (i: typeof issues.$inferSelect, answers: number): IssueRow => ({ id: i.id, kind: i.kind as IssueKind, title: i.title, state: i.state as IssueState, fixedIn: i.fixedIn, createdAt: i.createdAt, answers });

export async function listIssues(): Promise<IssueRow[]> {
  const db = await getDb();
  const rows = await db
    .select({ i: issues, n: sql<number>`(SELECT count(*) FROM issue_answers a WHERE a.issue_id = "issues"."id" AND a.shown = 1)` })
    .from(issues)
    .where(isPublic)
    .orderBy(desc(issues.publicAt))
    .limit(LIST);
  return rows.map(({ i, n }) => row(i, Number(n)));
}

const pictureCols = { id: issuePictures.id, issueId: issuePictures.issueId, width: issuePictures.width, height: issuePictures.height, shown: issuePictures.shown };

export async function readIssue(id: string): Promise<IssueDto | null> {
  const db = await getDb();
  const [i] = await db.select().from(issues).where(and(eq(issues.id, id), isPublic));
  if (!i) return null;
  const [replies, pictures] = await Promise.all([
    db.select().from(issueAnswers).where(and(eq(issueAnswers.issueId, id), eq(issueAnswers.shown, 1))).orderBy(asc(issueAnswers.createdAt)),
    db.select(pictureCols).from(issuePictures).where(and(eq(issuePictures.issueId, id), eq(issuePictures.shown, 1))),
  ]);
  return {
    ...row(i, replies.length),
    body: i.body,
    expected: i.expected,
    device: i.device,
    replies: replies.map((r) => ({ ours: !!r.ours, body: r.body, createdAt: r.createdAt })),
    pictures: pictures.map(({ id: p, width, height }) => ({ id: p, width, height })),
  };
}

/** What everybody may read, kept in memory: a busy day of visitors is no reads of the database. Another server's change shows within this. */
const FRESH_MS = 30_000;
let kept: { at: number; list: Promise<IssueRow[]> } | null = null;
const keptIssues = new LruCache<Promise<IssueDto | null>>({ maxEntries: 200, ttlMs: FRESH_MS });
/** After anything a moderator or a writer changed: a report taken back is gone here at once. */
function forget() {
  kept = null;
  keptIssues.clear();
}

export function publicList(now = Date.now()): Promise<IssueRow[]> {
  if (!kept || now - kept.at >= FRESH_MS) {
    const list = listIssues();
    const mine = (kept = { at: now, list });
    // A database that doesn't answer is asked again by the next visitor.
    list.catch(() => kept === mine && (kept = null));
  }
  return kept.list;
}

/** One of them. An address somebody made up isn't in the list, and the database isn't asked. */
export async function publicIssue(id: string): Promise<IssueDto | null> {
  if (!(await publicList()).some((i) => i.id === id)) return null;
  let one = keptIssues.get(id);
  if (!one) {
    one = readIssue(id);
    keptIssues.set(id, one);
    one.catch(() => keptIssues.delete(id));
  }
  return one;
}

/** A picture everybody may see, or any for a moderator. */
export async function readPicture(id: string, moderator: boolean) {
  const db = await getDb();
  const [p] = await db
    .select({ mime: issuePictures.mime, bytes: issuePictures.bytes })
    .from(issuePictures)
    .innerJoin(issues, eq(issues.id, issuePictures.issueId))
    .where(and(eq(issuePictures.id, id), moderator ? undefined : and(eq(issuePictures.shown, 1), isPublic)));
  return p ?? null;
}

const own = (id: string, key: string) => and(eq(issues.id, id), eq(issues.keyHash, fingerprint(key)));

export async function readMine(id: string, key: string): Promise<MyIssueDto | null> {
  const db = await getDb();
  const [i] = await db.select().from(issues).where(own(id, key));
  if (!i) return null;
  const [replies, pictures] = await Promise.all([
    db.select().from(issueAnswers).where(eq(issueAnswers.issueId, id)).orderBy(asc(issueAnswers.createdAt)),
    db.select(pictureCols).from(issuePictures).where(eq(issuePictures.issueId, id)),
  ]);
  const secret = PRIVATE_KINDS.has(i.kind);
  return {
    ...row(i, replies.length),
    body: i.body,
    expected: i.expected,
    device: i.device,
    place: i.place,
    happened: i.happened,
    shown: !!i.shown && !secret,
    private: secret,
    refused: i.refusedAt !== null,
    replies: replies.map((r) => ({ ours: !!r.ours, body: r.body, createdAt: r.createdAt, waiting: !r.ours && !r.shown && !secret })),
    pictures: pictures.map(({ id: p, width, height }) => ({ id: p, width, height })),
  };
}

export async function answerMine(id: string, key: string, body: string, now = Date.now()): Promise<{ danger: boolean } | "gone" | "refused" | "full"> {
  const db = await getDb();
  const [i] = await db.select({ refusedAt: issues.refusedAt }).from(issues).where(own(id, key));
  if (!i) return "gone";
  if (i.refusedAt !== null) return "refused";
  const said = thoughts(body);
  // Counted and written in one statement: a hundred at the same moment aren't more either.
  const made = await db.all<{ id: string }>(
    sql`INSERT INTO issue_answers (id, issue_id, ours, body, shown, auto, created_at) SELECT ${randomUUID()}, ${id}, 0, ${body}, 0, ${said.reason}, ${now} WHERE (SELECT count(*) FROM issue_answers WHERE issue_id = ${id} AND ours = 0) < ${MAX_ANSWERS} RETURNING id`,
  );
  if (!made.length) return "full";
  // It's our turn again, also when our last action was in this very moment, and nobody was told of this by mail.
  await db.update(issues).set({ changedAt: now, theirsAt: sql`max(${now}, coalesce(${issues.oursAt}, 0) + 1)`, toldAt: null }).where(eq(issues.id, id));
  return { danger: said.danger };
}

/** Its answers and pictures first: the connections don't all look after what belongs together. */
async function erase(ids: readonly string[]) {
  if (!ids.length) return;
  const db = await getDb();
  await db.batch([
    db.delete(issuePictures).where(inArray(issuePictures.issueId, [...ids])),
    db.delete(issueAnswers).where(inArray(issueAnswers.issueId, [...ids])),
    db.delete(issues).where(inArray(issues.id, [...ids])),
  ]);
  forget();
}

/** Whatever became of it. */
export async function deleteMine(id: string, key: string): Promise<boolean> {
  const db = await getDb();
  const [i] = await db.select({ id: issues.id }).from(issues).where(own(id, key));
  if (i) await erase([id]);
  return !!i;
}

/** "Happens to me too". */
export async function sameHere(id: string): Promise<boolean> {
  const db = await getDb();
  const done = await db.update(issues).set({ same: sql`${issues.same} + 1` }).where(and(eq(issues.id, id), isPublic)).returning({ id: issues.id });
  return done.length > 0;
}

/** For the moderators: of each kind so many, so that none hides another, and what waits for us first. */
export async function issueQueue(): Promise<IssueQueueDto> {
  const db = await getDb();
  const waits = sql`(CASE WHEN ${issues.refusedAt} IS NOT NULL THEN 3 WHEN ${waiting} THEN 0 WHEN ${issues.state} IN ('fixed', 'closed') THEN 2 ELSE 1 END)`;
  // Of what waits, who has waited longest comes first; of the rest, what changed last.
  const since = sql`(CASE WHEN ${waiting} THEN (CASE WHEN ${untouched} THEN ${issues.createdAt} ELSE ${issues.theirsAt} END) END)`;
  const [all, open, ...lists] = await Promise.all([
    db.select({ kind: issues.kind, n: count() }).from(issues).groupBy(issues.kind),
    db.select({ kind: issues.kind, n: count() }).from(issues).where(waiting).groupBy(issues.kind),
    ...(["warning", "security", "bug", "idea"] as const).map((kind) => db.select({ i: issues, rank: sql<number>`${waits}` }).from(issues).where(eq(issues.kind, kind)).orderBy(waits, asc(since), desc(issues.changedAt)).limit(QUEUE_OF_A_KIND)),
  ]);
  const n = (rows: { kind: string; n: number }[], kind: IssueKind) => rows.find((r) => r.kind === kind)?.n ?? 0;
  const counts = Object.fromEntries(ISSUE_KINDS.map((k) => [k, { waiting: n(open, k), all: n(all, k) }])) as IssueQueueDto["counts"];
  // The sort keeps the kinds in their order within a rank: warnings, holes, then the rest.
  const list = lists.flat().sort((a, b) => Number(a.rank) - Number(b.rank)).map(({ i, rank }) => ({ ...i, waits: Number(rank) !== 0 ? null : i.oursAt === null && !i.shown && i.state === "open" ? ("report" as const) : ("answer" as const) }));
  if (!list.length) return { issues: [], counts };
  const ids = list.map((i) => i.id);
  const [replies, pictures] = await Promise.all([
    db.select().from(issueAnswers).where(inArray(issueAnswers.issueId, ids)).orderBy(asc(issueAnswers.createdAt)),
    db.select(pictureCols).from(issuePictures).where(inArray(issuePictures.issueId, ids)),
  ]);
  const found = list.map((i) => {
    const mine = replies.filter((r) => r.issueId === i.id);
    return {
      ...row(i, mine.length),
      body: i.body,
      expected: i.expected,
      device: i.device,
      place: i.place,
      happened: i.happened,
      waits: i.waits,
      shown: !!i.shown,
      private: PRIVATE_KINDS.has(i.kind),
      auto: i.auto,
      same: i.same,
      changedAt: i.changedAt,
      refused: i.refusedAt !== null,
      replies: mine.map((r) => ({ id: r.id, ours: !!r.ours, body: r.body, createdAt: r.createdAt, shown: !!r.shown, auto: r.auto })),
      pictures: pictures.filter((p) => p.issueId === i.id).map(({ id, width, height, shown }) => ({ id, width, height, shown: !!shown })),
    };
  });
  return { issues: found, counts };
}

/** What a moderator presses. False when it isn't there, or may not be: a private one is never shown. */
export async function actOnIssue(a: IssueAction, now = Date.now()): Promise<boolean> {
  try {
    return await act(a, now);
  } finally {
    forget();
  }
}

const ourTurnDone = (now: number) => sql`max(${now}, coalesce(${issues.theirsAt}, 0))`;

async function act(a: IssueAction, now: number): Promise<boolean> {
  const db = await getDb();
  const change = async (set: Partial<typeof issues.$inferInsert>, more = isNotNull(issues.id) as SQL | undefined) => "id" in a && (await db.update(issues).set({ ...set, changedAt: now, oursAt: ourTurnDone(now) }).where(and(eq(issues.id, a.id), more)).returning({ id: issues.id })).length > 0;
  // What everybody may see changes with these.
  const publicAt = now;
  switch (a.action) {
    case "show":
      return change({ shown: 1, title: a.title, publicAt }, and(notInArray(issues.kind, PRIVATE), isNull(issues.refusedAt)));
    case "hide":
      return change({ shown: 0 });
    case "private":
      return change({ shown: 0, kind: a.kind });
    case "state": {
      const done = a.state === "fixed" || a.state === "closed";
      return change({ state: a.state, fixedIn: a.state === "fixed" ? (a.fixedIn ?? null) : null, doneAt: done ? now : null, publicAt });
    }
    case "refuse":
      return change({ shown: 0, refusedAt: now });
    case "refuse-all": {
      // Only what nobody has touched: one that somebody else has let through or answered in the meantime stays.
      const done = await db.update(issues).set({ shown: 0, refusedAt: now, changedAt: now, oursAt: ourTurnDone(now) }).where(and(inArray(issues.id, a.ids), untouched)).returning({ id: issues.id });
      return done.length > 0;
    }
    case "restore":
      return change({ refusedAt: null, shown: 0 });
    case "seen":
      return change({});
    case "delete": {
      const [i] = await db.select({ id: issues.id }).from(issues).where(eq(issues.id, a.id));
      if (i) await erase([a.id]);
      return !!i;
    }
    case "answer": {
      if (!(await change({ publicAt }, isNull(issues.refusedAt)))) return false;
      await db.insert(issueAnswers).values({ id: randomUUID(), issueId: a.id, ours: 1, body: a.body, shown: 1, createdAt: now });
      return true;
    }
    case "part": {
      const table = a.what === "answer" ? issueAnswers : issuePictures;
      const done = a.do === "delete" ? await db.delete(table).where(eq(table.id, a.part)).returning({ id: table.issueId }) : await db.update(table).set({ shown: a.do === "show" ? 1 : 0 }).where(eq(table.id, a.part)).returning({ id: table.issueId });
      if (done.length) await db.update(issues).set({ publicAt, ...(a.what === "answer" && { oursAt: ourTurnDone(now) }) }).where(eq(issues.id, done[0]!.id));
      return done.length > 0;
    }
  }
}

let prunedAt = 0;
/** Deletes what we said we wouldn't keep. Looks once an hour at most. */
export async function pruneIssues(now = Date.now(), force = false) {
  if (!force && now - prunedAt < 3_600_000) return;
  prunedAt = now;
  const db = await getDb();
  const old = await db
    .select({ id: issues.id })
    .from(issues)
    .where(
      or(
        lt(issues.refusedAt, now - KEEP.refused),
        and(inArray(issues.kind, PRIVATE), lt(issues.changedAt, now - KEEP.private)),
        and(eq(issues.shown, 0), notInArray(issues.kind, PRIVATE), lt(issues.changedAt, now - KEEP.hidden)),
      ),
    )
    .limit(200);
  await erase(old.map((o) => o.id));
  await db.delete(issuePictures).where(inArray(issuePictures.issueId, db.select({ id: issues.id }).from(issues).where(lt(issues.doneAt, now - KEEP.pictures))));
}
