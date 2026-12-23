import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// A throwaway database for the real repository code (getDb reads DATABASE_URL once).
const dir = mkdtempSync(path.join(tmpdir(), "sc-mod-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;

type Community = typeof import("./community-repo");
type Moderation = typeof import("./moderation-repo");
let c: Community;
let m: Moderation;

const ALICE = "u-alice";
const BOB = "u-bob";
const CARL = "u-carl";
const DANA = "u-dana";

beforeAll(async () => {
  c = await import("./community-repo");
  m = await import("./moderation-repo");
  const { getDb } = await import("../db/client");
  const { users } = await import("../db/schema");
  const db = await getDb();
  const now = Date.now();
  await db.insert(users).values(
    [ALICE, BOB, CARL, DANA].map((id) => ({ id, username: id.slice(2), email: `${id}@x.io`, passwordHash: "h", displayName: id.slice(2), avatarHue: 1, createdAt: now })),
  );
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const post = (userId: string, body = "Quarter-size hail") =>
  c.createPost({ userId, body, category: "hail", severity: 1, lat: 35.2, lon: -97.4, conditions: null, image: null });
const feedIds = async (viewer: string | null) => (await c.listPosts({ sort: "latest" }, viewer)).posts.map((p) => p.id);

describe("blocking", () => {
  it("hides each person's reports and comments from the other, both ways", async () => {
    const p = await post(ALICE);
    const comment = await c.addComment(p, BOB, "Seeing it too");
    await m.block(ALICE, BOB);

    expect(await feedIds(BOB)).not.toContain(p); // the blocked person can't see the blocker
    expect(await feedIds(ALICE)).toContain(p);
    expect((await c.listComments(p, ALICE)).map((x) => x.id)).not.toContain(comment); // and the blocker doesn't see them
    expect((await c.listComments(p, CARL)).map((x) => x.id)).toContain(comment); // everyone else does
    expect((await c.listPosts({ sort: "latest" }, ALICE)).posts.find((x) => x.id === p)?.comments).toBe(0);
    expect(await m.blockedBetween(BOB, ALICE)).toBe(true);
    expect(await m.isBlocking(BOB, ALICE)).toBe(false);
    expect((await m.listBlocked(ALICE)).map((b) => b.username)).toEqual(["bob"]);

    await m.unblock(ALICE, BOB);
    expect(await feedIds(BOB)).toContain(p);
    expect(await m.blockedBetween(ALICE, BOB)).toBe(false);
  });
});

describe("flags", () => {
  it("hides a report after enough different people flag it, except from its author", async () => {
    const p = await post(DANA, "Totally real tornado");
    expect(await m.createFlag(DANA, { type: "post", id: p, reason: "spam" })).toMatchObject({ ok: false, status: 400 }); // not your own

    expect(await m.createFlag(ALICE, { type: "post", id: p, reason: "misleading" })).toEqual({ ok: true, hidden: false });
    expect(await m.createFlag(ALICE, { type: "post", id: p, reason: "spam" })).toEqual({ ok: true, hidden: false }); // repeats don't count
    expect(await m.createFlag(BOB, { type: "post", id: p, reason: "misleading" })).toEqual({ ok: true, hidden: false });
    expect(await m.createFlag(CARL, { type: "post", id: p, reason: "misleading", details: "Clear skies here" })).toEqual({ ok: true, hidden: true });

    expect(await feedIds(null)).not.toContain(p);
    expect(await feedIds(ALICE)).not.toContain(p);
    const own = (await c.listPosts({ sort: "latest" }, DANA)).posts.find((x) => x.id === p);
    expect(own?.hidden).toBe(true);

    const queue = (await m.moderationQueue()).items;
    const item = queue.find((i) => i.type === "post" && i.id === p);
    expect(item).toMatchObject({ hidden: true, body: "Totally real tornado", author: { username: "dana" } });
    expect(item?.flags).toHaveLength(3);

    await m.keepContent("post", p);
    expect(await feedIds(null)).toContain(p);
    expect((await m.moderationQueue()).items.some((i) => i.id === p)).toBe(false);
  });

  it("removes a report with its flags, and flags an account by id", async () => {
    const p = await post(DANA, "Spam spam spam");
    await m.createFlag(ALICE, { type: "post", id: p, reason: "spam" });
    expect(await m.removeContent("post", p)).toBe(true);
    expect(await feedIds(null)).not.toContain(p);
    expect((await m.moderationQueue()).items.some((i) => i.id === p)).toBe(false);

    expect(await m.createFlag(ALICE, { type: "user", id: "dana", reason: "harassment" })).toEqual({ ok: true, hidden: false });
    expect((await m.moderationQueue()).items.find((i) => i.type === "user")).toMatchObject({ id: DANA, author: { username: "dana" } });
    expect(await m.createFlag(ALICE, { type: "post", id: "missing", reason: "spam" })).toMatchObject({ ok: false, status: 404 });
  });
});

describe("suspensions", () => {
  it("hides a suspended account's reports from others until lifted, and closes flags against it", async () => {
    const p = await post(CARL, "Funnel cloud");
    const until = await m.suspendUser(CARL, 7);
    expect(until).toBeGreaterThan(Date.now());
    expect(await feedIds(ALICE)).not.toContain(p);
    expect(await feedIds(CARL)).toContain(p); // still visible to themselves
    expect((await c.getProfile("carl"))?.suspendedUntil).toBe(until);

    await m.suspendUser(DANA, 0);
    expect((await m.moderationQueue()).items.some((i) => i.type === "user" && i.id === DANA)).toBe(false);

    // Out of the queue, but still where a moderator can lift it.
    expect((await m.suspendedAccounts()).map((a) => a.username)).toEqual(["carl", "dana"]);

    await m.unsuspendUser(CARL);
    expect((await m.suspendedAccounts()).map((a) => a.username)).toEqual(["dana"]);
    expect(await feedIds(ALICE)).toContain(p);
    expect((await c.getProfile("carl"))?.suspendedUntil).toBeNull();
  });
});

describe("the queue", () => {
  const OLD = "u-old";
  const many = ["u-n1", "u-n2", "u-n3", "u-n4", "u-n5", ...Array.from({ length: 20 }, (_, i) => `u-m${i}`)];
  /** Posted and held as the auto mod does it, `ago` minutes back. */
  const held = async (userId: string, category: "tornado" | "hail" | "observation", ago: number, over: { body?: string; severity?: number; place?: string } = {}) => {
    const { getDb } = await import("../db/client");
    const { automodHolds, posts } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    const { sendToModerators } = await import("./automod");
    const id = await c.createPost({ userId, body: over.body ?? "mister, you are a liar", category, severity: over.severity ?? 1, lat: 35.34, lon: -97.49, place: over.place, conditions: null, image: null });
    const db = await getDb();
    await db.update(posts).set({ hidden: 1 }).where(eq(posts.id, id));
    await sendToModerators({ reason: "insult", found: "you are a liar", print: id }, userId, "post", id);
    await db.update(automodHolds).set({ createdAt: Date.now() - ago * 60_000 }).where(eq(automodHolds.targetId, id));
    return id;
  };

  beforeAll(async () => {
    const { getDb } = await import("../db/client");
    const { flags, users } = await import("../db/schema");
    const db = await getDb();
    await db.delete(flags);
    await db.insert(users).values([OLD, ...many].map((id) => ({ id, username: id.slice(2), email: `${id}@x.io`, passwordHash: "h", displayName: id.slice(2), avatarHue: 1, createdAt: 1 })));
  });

  it("keeps an honest held report in sight whatever a handful of new accounts post", async () => {
    for (const [n, id] of many.entries()) for (let i = 0; i < (n < 5 ? 10 : 3); i++) await held(id, "observation", 900 - n * 20 - i);
    const honest = await held(OLD, "hail", 1, { body: "Baseball hail in Moore, windows broken, video https://bit.ly/abc", severity: 3, place: "Moore, OK" });
    const urgent = await held(DANA, "tornado", 0, { body: "Tornado on the ground" });
    const { items, waiting } = await m.moderationQueue();
    // A tornado nobody else can see first, whenever it was posted; then the other hazards.
    expect(items.slice(0, 2).map((i) => i.id)).toEqual([urgent, honest]);
    // With what a moderator needs to judge it.
    expect(items[1]!.report).toEqual({ category: "hail", severity: 3, place: "Moore, OK", lat: 35.34, lon: -97.49 });
    expect(items).toHaveLength(50);
    const per = (id: string) => items.filter((i) => i.author!.username === id.slice(2));
    expect(per("u-n1")).toHaveLength(3);
    expect(per("u-n1").map((i) => i.more)).toEqual([undefined, undefined, 7]);
    // Three each of the first five and of the twenty after them, and the two above, less the 50 shown.
    expect(waiting).toBe(25 * 3 + 2 - 50);
  });

  it("moves on to an account's next ones once some are dealt with", async () => {
    const mine = (await m.moderationQueue()).items.filter((i) => i.author!.username === "n1");
    await m.removeContent("post", mine[0]!.id);
    const now = (await m.moderationQueue()).items.filter((i) => i.author!.username === "n1");
    expect(now).toHaveLength(3);
    expect(now.map((i) => i.id)).not.toContain(mine[0]!.id);
    expect(now.at(-1)!.more).toBe(6);
  });
});
