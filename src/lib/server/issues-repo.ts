import "server-only";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, exists, inArray, isNotNull, isNull, lt, ne, notExists, notInArray, or, sql, type SQL } from "drizzle-orm";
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

/** Answers of its writer that no moderator has seen. */
const unseen = sql`a.issue_id = "issues"."id" AND a.ours = 0 AND a.seen = 0`;
/** It's our turn: with the report itself, or with an answer to it. Asked of the texts themselves, so none can be there without waiting. */
const waiting = and(isNull(issues.refusedAt), sql`("issues"."seen" = 0 OR EXISTS (SELECT 1 FROM issue_answers a WHERE ${unseen}))`);
/** Nobody of us has decided about it or answered yet. */
const unanswered = and(eq(issues.seen, 0), eq(issues.shown, 0), eq(issues.state, "open"), isNull(issues.refusedAt), sql`NOT EXISTS (SELECT 1 FROM issue_answers a WHERE a.issue_id = "issues"."id" AND a.ours = 1)`);
/** Nor has its writer: there's nothing but the report. */
const untouched = and(unanswered, sql`NOT EXISTS (SELECT 1 FROM issue_answers a WHERE a.issue_id = "issues"."id")`);

/** Whether there's room for one more of this kind, and for its pictures. */
export async function roomFor(kind: IssueKind): Promise<{ text: boolean; pictures: boolean }> {
  const db = await getDb();
  const warning = kind === "warning";
  const [row] = await db.select({ n: count() }).from(issues).where(and(unanswered, warning ? eq(issues.kind, "warning") : ne(issues.kind, "warning")));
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

export interface Untold {
  reports: string[];
  answers: string[];
}
/** What waits for a moderator and has to be known soon: how many reports, and which of them, or of the answers to them, nobody was told of yet. */
export async function toTell(): Promise<{ warnings: number; holes: number; untold: Untold }> {
  const db = await getDb();
  const urgent = and(waiting, inArray(issues.kind, PRIVATE));
  const [counts, reports, answers] = await Promise.all([
    db.select({ kind: issues.kind, n: count() }).from(issues).where(urgent).groupBy(issues.kind),
    db.select({ id: issues.id }).from(issues).where(and(urgent, eq(issues.seen, 0), isNull(issues.toldAt))).orderBy(asc(issues.createdAt)).limit(1000),
    db
      .select({ id: issueAnswers.id })
      .from(issueAnswers)
      .innerJoin(issues, eq(issues.id, issueAnswers.issueId))
      .where(and(eq(issueAnswers.ours, 0), eq(issueAnswers.seen, 0), isNull(issueAnswers.toldAt), isNull(issues.refusedAt), inArray(issues.kind, PRIVATE)))
      .orderBy(asc(issueAnswers.createdAt))
      .limit(1000),
  ]);
  const n = (kind: IssueKind) => counts.find((c) => c.kind === kind)?.n ?? 0;
  return { warnings: n("warning"), holes: n("security"), untold: { reports: reports.map((r) => r.id), answers: answers.map((a) => a.id) } };
}
export async function told(untold: Untold, now = Date.now()) {
  const db = await getDb();
  await db.batch([
    db.update(issues).set({ toldAt: now }).where(inArray(issues.id, untold.reports)),
    db.update(issueAnswers).set({ toldAt: now }).where(inArray(issueAnswers.id, untold.answers)),
  ]);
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
  const said = thoughts(body);
  const answer = randomUUID();
  // Written in one statement, with all it depends on: a hundred at the same moment aren't more than the most, and none comes to a
  // report that was refused just now. It waits for us from the moment it's there (`waiting`).
  const [made] = await db.batch([
    db.all<{ id: string }>(
      sql`INSERT INTO issue_answers (id, issue_id, ours, body, shown, auto, created_at) SELECT ${answer}, "issues"."id", 0, ${body}, 0, ${said.reason}, ${now} FROM issues WHERE ${own(id, key)} AND "issues"."refused_at" IS NULL AND (SELECT count(*) FROM issue_answers a WHERE a.issue_id = "issues"."id" AND a.ours = 0) < ${MAX_ANSWERS} RETURNING id`,
    ),
    db.update(issues).set({ changedAt: now }).where(and(eq(issues.id, id), sql`EXISTS (SELECT 1 FROM issue_answers a WHERE a.id = ${answer})`)),
  ]);
  if (made.length) return { danger: said.danger };
  const [i] = await db.select({ refusedAt: issues.refusedAt }).from(issues).where(own(id, key));
  return !i ? "gone" : i.refusedAt !== null ? "refused" : "full";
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
  // Of what waits, who has waited longest comes first, by the oldest thing nobody has seen: who answers again keeps their place.
  const since = sql`(CASE WHEN ${waiting} THEN (CASE WHEN ${issues.seen} = 0 THEN ${issues.createdAt} ELSE (SELECT min(a.created_at) FROM issue_answers a WHERE ${unseen}) END) END)`;
  const [all, open, ...lists] = await Promise.all([
    db.select({ kind: issues.kind, n: count() }).from(issues).groupBy(issues.kind),
    db.select({ kind: issues.kind, n: count() }).from(issues).where(waiting).groupBy(issues.kind),
    ...(["warning", "security", "bug", "idea"] as const).map((kind) => db.select({ i: issues, rank: sql<number>`${waits}` }).from(issues).where(eq(issues.kind, kind)).orderBy(waits, asc(since), desc(issues.changedAt)).limit(QUEUE_OF_A_KIND)),
  ]);
  const n = (rows: { kind: string; n: number }[], kind: IssueKind) => rows.find((r) => r.kind === kind)?.n ?? 0;
  const counts = Object.fromEntries(ISSUE_KINDS.map((k) => [k, { waiting: n(open, k), all: n(all, k) }])) as IssueQueueDto["counts"];
  // The sort keeps the kinds in their order within a rank: warnings, holes, then the rest.
  const list = lists.flat().sort((a, b) => Number(a.rank) - Number(b.rank)).map((r) => r.i);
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
      waits: i.refusedAt === null && (!i.seen || mine.some((r) => !r.ours && !r.seen)),
      untouched: !i.seen && !i.shown && i.state === "open" && i.refusedAt === null && !mine.length,
      shown: !!i.shown,
      private: PRIVATE_KINDS.has(i.kind),
      auto: i.auto,
      same: i.same,
      changedAt: i.changedAt,
      refused: i.refusedAt !== null,
      replies: mine.map((r) => ({ id: r.id, ours: !!r.ours, body: r.body, createdAt: r.createdAt, shown: !!r.shown, unseen: !r.ours && !r.seen, auto: r.auto })),
      pictures: pictures.filter((p) => p.issueId === i.id).map(({ id, width, height, shown }) => ({ id, width, height, shown: !!shown })),
    };
  });
  return { issues: found, counts };
}

/** "newer": the writer has answered since the moderator's screen was drawn, and this would do away with it unread. */
export type Acted = "ok" | "gone" | "newer";

/** What a moderator presses. "gone" when it isn't there, or may not be: a private one is never shown. */
export async function actOnIssue(a: IssueAction, now = Date.now()): Promise<Acted> {
  try {
    return await act(a, now);
  } finally {
    forget();
  }
}

type Change = Partial<typeof issues.$inferInsert>;
const live = isNull(issues.refusedAt);
const is = (rows: readonly unknown[]): Acted => (rows.length ? "ok" : "gone");

/** What becomes of the report itself, and which reports it may be done to. `publicAt`: everybody may see that something changed. */
function changeBy(a: Extract<IssueAction, { read: string[] }>, now: number): [Change, SQL | undefined] {
  switch (a.action) {
    case "show":
      return [{ shown: 1, title: a.title, publicAt: now }, and(notInArray(issues.kind, PRIVATE), live)];
    case "hide":
      return [{ shown: 0 }, live];
    case "state": {
      const done = a.state === "fixed" || a.state === "closed";
      return [{ state: a.state, fixedIn: a.state === "fixed" ? (a.fixedIn ?? null) : null, doneAt: done ? now : null, publicAt: now }, live];
    }
    case "answer":
      return [{ publicAt: now }, live];
    case "refuse":
      return [{ shown: 0, refusedAt: now }, live];
    default:
      return [{}, live];
  }
}

async function act(a: IssueAction, now: number): Promise<Acted> {
  const db = await getDb();
  if (a.action === "refuse-all")
    // Only what nobody has touched: one that somebody else has let through or answered in the meantime stays.
    return is(await db.update(issues).set({ shown: 0, seen: 1, refusedAt: now, changedAt: now }).where(and(inArray(issues.id, a.ids), untouched)).returning({ id: issues.id }));
  if (a.action === "restore" || a.action === "private") {
    // Somebody has to look at it anew, and is told of it.
    const anew: Change = { shown: 0, seen: 0, toldAt: null, changedAt: now, ...(a.action === "restore" ? { refusedAt: null } : { kind: a.kind }) };
    return is(await db.update(issues).set(anew).where(and(eq(issues.id, a.id), a.action === "restore" ? isNotNull(issues.refusedAt) : live)).returning({ id: issues.id }));
  }
  if (a.action === "part") {
    const table = a.what === "answer" ? issueAnswers : issuePictures;
    const which = eq(table.id, a.part);
    const shown = a.do === "show" ? 1 : 0;
    const [, done] = await db.batch([
      db.update(issues).set({ publicAt: now }).where(inArray(issues.id, db.select({ id: table.issueId }).from(table).where(which))),
      // Of the marks only this answer's own: the report, and other answers, wait as before.
      a.do === "delete" ? db.delete(table).where(which).returning({ id: table.id }) : a.what === "answer" ? db.update(issueAnswers).set({ shown, seen: 1 }).where(which).returning({ id: issueAnswers.id }) : db.update(issuePictures).set({ shown }).where(which).returning({ id: issuePictures.id }),
    ]);
    return is(done);
  }

  const theirs = and(eq(issueAnswers.issueId, a.id), eq(issueAnswers.ours, 0));
  const newer = db.select({ one: sql`1` }).from(issueAnswers).where(and(theirs, eq(issueAnswers.seen, 0), notInArray(issueAnswers.id, a.read)));
  /** What does away with a report may not take an answer with it that wasn't on the screen. */
  const newerOrGone = async (): Promise<Acted> => ((await db.select({ id: issues.id }).from(issues).where(and(eq(issues.id, a.id), exists(newer)))).length ? "newer" : "gone");
  if (a.action === "delete") {
    const which = and(eq(issues.id, a.id), notExists(newer));
    const [, done] = await db.batch([
      db.delete(issuePictures).where(inArray(issuePictures.issueId, db.select({ id: issues.id }).from(issues).where(which))),
      db.delete(issues).where(which).returning({ id: issues.id }),
      // The connections don't all look after what belongs together.
      db.delete(issueAnswers).where(and(eq(issueAnswers.issueId, a.id), notExists(db.select({ id: issues.id }).from(issues).where(eq(issues.id, a.id))))),
    ]);
    return done.length ? "ok" : newerOrGone();
  }

  const [set, may] = changeBy(a, now);
  const which = and(eq(issues.id, a.id), may, a.action === "refuse" ? notExists(newer) : undefined);
  const change = db.update(issues).set({ ...set, seen: 1, changedAt: now }).where(which).returning({ id: issues.id });
  // All of it or nothing. The report comes last: what the others ask of it is as it was.
  const all = await db.batch([
    db.update(issueAnswers).set({ seen: 1 }).where(and(theirs, inArray(issueAnswers.id, a.read), exists(db.select({ id: issues.id }).from(issues).where(which)))),
    ...(a.action === "answer" ? [db.run(sql`INSERT INTO issue_answers (id, issue_id, ours, body, shown, created_at) SELECT ${randomUUID()}, "issues"."id", 1, ${a.body}, 1, ${now} FROM issues WHERE ${which}`)] : []),
    change,
  ]);
  const done = all.at(-1) as Awaited<typeof change>;
  return done.length ? "ok" : a.action === "refuse" ? newerOrGone() : "gone";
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
