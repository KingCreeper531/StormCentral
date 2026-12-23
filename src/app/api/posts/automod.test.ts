import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/session";

// The whole way through on a throwaway database: what a writer is told, what others see, what moderators get.
const dir = mkdtempSync(path.join(tmpdir(), "sc-automod-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;

const session = vi.hoisted(() => ({ user: null as SessionUser | null, after: [] as (() => unknown)[] }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void session.after.push(fn) }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), getSessionUser: async () => session.user, createSession: async () => {} }));
vi.mock("@/lib/server/rate-limit", () => ({ rateLimit: async () => ({ ok: true }), clientIp: () => "test" }));
vi.mock("@/lib/server/reverse-geocode", () => ({ placeNameAt: async () => "Norman, OK" }));
const mping = vi.hoisted(() => ({ sendPostToMping: vi.fn(async () => {}) }));
vi.mock("@/lib/server/mping", () => ({ mpingEnabled: () => true, ...mping }));

const reports = await import("./route");
const replies = await import("./[id]/comments/route");
const account = await import("../account/route");
const register = await import("../auth/register/route");
const moderation = await import("../moderation/route");
const { getDb } = await import("@/lib/db/client");
const { automodHolds, users, posts } = await import("@/lib/db/schema");
const { eq } = await import("drizzle-orm");

const DAY = 86_400_000;
const person = (username: string, extra: Partial<SessionUser> = {}): SessionUser => ({ id: `u-${username}`, username, displayName: username, avatarHue: 1, avatarUrl: null, moderator: false, suspendedUntil: null, ...extra });
const ANA = person("ana");
const BEN = person("ben");
const NEW = person("newbie");
const MOD = person("mia", { moderator: true });

const headers = { host: "storm.test", origin: "https://storm.test" };
const json = (url: string, method: string, body: unknown) => new Request(`https://storm.test${url}`, { method, headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) });
const as = (user: SessionUser | null) => void (session.user = user);

async function report(user: SessionUser, body: string, extra: Record<string, string> = {}) {
  as(user);
  const form = new FormData();
  for (const [k, v] of Object.entries({ body, category: "observation", severity: "0", lat: "35.2226", lon: "-97.4395", ...extra })) form.set(k, v);
  const res = await reports.POST(new Request("https://storm.test/api/posts", { method: "POST", headers, body: form }));
  return { status: res.status, ...((await res.json()) as { id?: string; held?: string; removed?: string; error?: string; reason?: string; danger?: boolean }) };
}
async function reply(user: SessionUser, postId: string, body: string) {
  as(user);
  const res = await replies.POST(json(`/api/posts/${postId}/comments`, "POST", { body }), { params: Promise.resolve({ id: postId }) });
  return { status: res.status, ...((await res.json()) as { id?: string; held?: string; error?: string; reason?: string }) };
}
async function feed(user: SessionUser | null) {
  as(user);
  return ((await (await reports.GET(new Request("https://storm.test/api/posts"))).json()) as { posts: import("@/lib/community").PostDto[] }).posts;
}
async function queue() {
  as(MOD);
  return ((await (await moderation.GET()).json()) as { items: import("@/lib/community").QueueItemDto[] }).items;
}
const act = (body: unknown) => (as(MOD), moderation.POST(json("/api/moderation", "POST", body)));

beforeAll(async () => {
  const db = await getDb();
  await db.insert(users).values(
    [ANA, BEN, NEW, MOD].map((u) => ({ id: u.id, username: u.username, email: `${u.username}@x.io`, passwordHash: "h", displayName: u.username, avatarHue: 1, createdAt: Date.now() - (u === NEW ? 0 : 30 * DAY) })),
  );
});
beforeEach(() => vi.clearAllMocks());
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("a report", () => {
  it("goes up as before when nothing is wrong with it", async () => {
    const r = await report(ANA, "Shelf cloud moving in, damn that's pretty");
    expect(r).toEqual({ status: 201, id: expect.any(String) });
    expect((await feed(null)).map((p) => p.id)).toContain(r.id);
  });

  it("is sent back with the reason, and goes up once that's fixed", async () => {
    const r = await report(ANA, "Shelf cloud over Norman. Call my nephew at 405 555 0164 for prints");
    expect(r).toMatchObject({ status: 400, reason: "contact", error: expect.stringContaining("phone number") });
    expect((await feed(ANA)).some((p) => p.body.includes("nephew"))).toBe(false);
    expect((await report(ANA, "Shelf cloud over Norman")).status).toBe(201);
  });

  it("that isn't certain waits: only its writer sees it, with the reason, until a moderator lets it through", async () => {
    const r = await report(ANA, "Hardware store in Moore has tarps at half price", { mping: "x" });
    const held = r.held;
    expect(r).toMatchObject({ status: 201, held: "spam" });
    expect(mping.sendPostToMping).not.toHaveBeenCalled();
    expect((await feed(BEN)).some((p) => p.id === r.id)).toBe(false);
    expect((await feed(ANA)).find((p) => p.id === r.id)).toMatchObject({ hidden: true, held });

    const item = (await queue()).find((i) => i.id === r.id)!;
    expect(item).toMatchObject({ type: "post", hidden: true, flags: [], auto: [{ reason: held, found: expect.any(String) }], author: { username: "ana" } });

    expect((await act({ action: "keep", type: "post", id: r.id })).status).toBe(200);
    expect((await feed(BEN)).find((p) => p.id === r.id)?.held).toBeUndefined();
    expect((await queue()).some((i) => i.id === r.id)).toBe(false);
    // The same words again aren't held again, from anyone.
    expect((await report(BEN, "Hardware store in Moore has tarps at half price!")).held).toBeUndefined();
  });

  it("of a tornado is never sent back for its words", async () => {
    const r = await report(ANA, "Tornado on the ground near Shawnee, call Jim at 405 555 0164", { category: "tornado", severity: "3" });
    expect(r).toMatchObject({ status: 201, removed: "contact" });
    expect((await feed(null)).find((p) => p.id === r.id)?.body).toBe("Tornado on the ground near Shawnee, call Jim at [contact removed]");
    expect(await report(ANA, "Tornado coming, hope it kills you all, fuck you", { category: "tornado" })).toMatchObject({ status: 201, held: "threat" });
  });

  it("from someone in danger goes up, and says so", async () => {
    expect(await report(ANA, "We are trapped in the attic at 412 Elm Street, water rising, 405 555 0123", { category: "flooding" })).toEqual({ status: 201, id: expect.any(String), danger: true });
  });

  it("from someone in danger never waits because of how often they write", async () => {
    const help = "Help, we are trapped in the basement, the house is gone";
    for (let i = 0; i < 6; i++) {
      const r = await report(NEW, i < 3 ? help : `${help} ${i}`, { category: "tornado" });
      expect(r, `${i}`).toMatchObject({ status: 201, danger: true });
      expect(r.held, `${i}`).toBeUndefined();
    }
  });

  it("sent twice by a double tap goes up once", async () => {
    expect((await report(BEN, "Nickel hail here", { category: "hail" })).status).toBe(201);
    expect(await report(BEN, "Nickel hail here", { category: "hail" })).toMatchObject({ status: 400, reason: "repeat" });
  });

  it("with a strange link waits when the account is a day old", async () => {
    const text = "Their story: https://www.kfor.com/weather/";
    expect(await report(NEW, text)).toMatchObject({ status: 201, held: "link" });
    expect((await report(BEN, text)).held).toBeUndefined();
  });

  it("by a moderator doesn't wait for a moderator", async () => {
    expect((await report(MOD, "Hardware store in Norman has tarps at half price")).held).toBeUndefined();
  });

  it("takes its place name from the map when the one sent along is foul", async () => {
    const r = await report(BEN, "Rain ended", { place: "fuck you all, OK" });
    expect((await feed(null)).find((p) => p.id === r.id)?.place).toBe("Norman, OK");
  });
});

describe("a comment", () => {
  it("is refused, held or posted like a report, and goes with its report", async () => {
    const { id } = await report(ANA, "Mammatus after the line went through");
    expect(await reply(BEN, id!, "go fuck yourself with your fake reports")).toMatchObject({ status: 400, reason: "insult" });
    const held = await reply(BEN, id!, "I'll find you and beat you to death");
    expect(held).toMatchObject({ status: 201, held: "threat" });
    expect((await reply(BEN, id!, "Beautiful!")).held).toBeUndefined();
    const read = async (u: SessionUser | null) => {
      as(u);
      return ((await (await replies.GET(new Request("https://storm.test/x"), { params: Promise.resolve({ id: id! }) })).json()) as { comments: import("@/lib/community").CommentDto[] }).comments;
    };
    expect((await read(ANA)).map((c) => c.body)).toEqual(["Beautiful!"]);
    expect((await read(BEN)).find((c) => c.id === held.id)).toMatchObject({ hidden: true, held: "threat" });
    expect((await queue()).find((i) => i.id === held.id)).toMatchObject({ type: "comment", postId: id, auto: [{ reason: "threat" }] });

    expect((await act({ action: "remove", type: "post", id })).status).toBe(200);
    const db = await getDb();
    expect(await db.select().from(automodHolds).where(eq(automodHolds.targetId, held.id!))).toEqual([]);
  });
});

describe("names and bios", () => {
  const save = async (user: SessionUser, displayName: string, bio = "") => {
    as(user);
    const res = await account.PATCH(json("/api/account", "PATCH", { displayName, bio }));
    return { status: res.status, ...((await res.json()) as { error?: string }) };
  };

  it("are sent back when they are certainly foul", async () => {
    expect(await save(ANA, "PussySlayer")).toMatchObject({ status: 400, error: expect.stringMatching(/^Pick another name/) });
    expect(await save(ANA, "Ana", "I hate jews")).toMatchObject({ status: 400, error: expect.stringMatching(/^Bio not saved/) });
    as(null);
    const res = await register.POST(json("/api/auth/register", "POST", { username: "KillAllJews", email: "k@x.io", password: "long enough here" }));
    expect(res.status).toBe(400);
  });

  it("are saved and looked at when they aren't, until they change", async () => {
    const bio = "More of my work at my site: storm-prints.shop";
    expect((await save(ANA, "Ana", bio)).status).toBe(200);
    expect((await queue()).find((i) => i.type === "user")).toMatchObject({ id: ANA.id, hidden: false, body: bio, auto: [{ reason: "link" }] });
    expect((await save(ANA, "Ana", "Spotter since 2011")).status).toBe(200);
    expect((await queue()).some((i) => i.type === "user")).toBe(false);
    // A moderator lets it through: saving it again doesn't bring it back.
    await save(ANA, "Ana", bio);
    expect((await act({ action: "keep", type: "user", id: ANA.id })).status).toBe(200);
    await save(ANA, "Ana B", bio);
    expect((await queue()).some((i) => i.type === "user")).toBe(false);
  });
});

it("still posts when the past can't be read", async () => {
  const { review } = await import("@/lib/server/automod");
  const db = await getDb();
  const spy = vi.spyOn(db, "batch").mockRejectedValue(new Error("down"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await review(ANA, { type: "comment", body: "Looks clear here" })).toMatchObject({ refused: null, hold: null });
  spy.mockRestore();
  log.mockRestore();
});

it("goes with the account", async () => {
  const db = await getDb();
  expect((await db.select().from(automodHolds).where(eq(automodHolds.userId, NEW.id))).length).toBeGreaterThan(0);
  const { hashPassword } = await import("@/lib/auth/password");
  await db.update(users).set({ passwordHash: await hashPassword("long enough here") }).where(eq(users.id, NEW.id));
  as(NEW);
  vi.spyOn(await import("@/lib/auth/session"), "destroySession").mockResolvedValue(undefined);
  expect((await account.DELETE(json("/api/account", "DELETE", { password: "long enough here" }))).status).toBe(200);
  expect(await db.select().from(automodHolds).where(eq(automodHolds.userId, NEW.id))).toEqual([]);
  expect(await db.select().from(posts).where(eq(posts.userId, NEW.id))).toEqual([]);
});
