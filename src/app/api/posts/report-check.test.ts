import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/session";
import type { PostDto, QueueItemDto } from "@/lib/community";
import type { StormCell } from "@/lib/feeds/storm-cells";
import type { EchoField } from "@/lib/report-check";
import type { Sources } from "@/lib/server/report-evidence";

// The info checker on a throwaway database, with the weather made up: what the card, the moderators, mPING and the
// Android app's background check get to see.
const dir = mkdtempSync(path.join(tmpdir(), "sc-check-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;

const session = vi.hoisted(() => ({ user: null as SessionUser | null, after: [] as (() => unknown)[] }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void session.after.push(fn) }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), getSessionUser: async () => session.user }));
vi.mock("@/lib/server/rate-limit", () => ({ rateLimit: async () => ({ ok: true }), clientIp: () => "test" }));
vi.mock("@/lib/server/reverse-geocode", () => ({ placeNameAt: async () => "Norman, OK" }));
vi.mock("@/lib/server/nws-sync", () => ({ maybeSyncNwsConfirmations: async () => 0 }));
const mping = vi.hoisted(() => ({ sendPostToMping: vi.fn(async (...args: unknown[]) => void args) }));
vi.mock("@/lib/server/mping", () => ({ mpingEnabled: () => true, ...mping }));

const sky = vi.hoisted(() => ({ now: {} as Record<string, unknown> }));
vi.mock("@/lib/server/report-evidence", async (orig) => {
  const real = await orig<typeof import("@/lib/server/report-evidence")>();
  const live = new Proxy({} as Sources, { get: (_, k: string) => async (...a: unknown[]) => (sky.now[k] as (...a: unknown[]) => unknown)(...a) });
  return { ...real, live };
});

const reports = await import("./route");
const verify = await import("./[id]/verify/route");
const moderation = await import("../moderation/route");
const checks = await import("@/lib/server/report-check");
const { deletePost } = await import("@/lib/server/community-repo");
const { getDb } = await import("@/lib/db/client");
const { posts, reportChecks, users } = await import("@/lib/db/schema");
const { eq } = await import("drizzle-orm");

const DAY = 86_400_000;
const MIN = 60_000;
const person = (username: string, extra: Partial<SessionUser> = {}): SessionUser => ({ id: `u-${username}`, username, displayName: username, avatarHue: 1, avatarUrl: null, moderator: false, suspendedUntil: null, ...extra });
const [ANA, BEN, CAM, NEW, NEW2] = ["ana", "ben", "cam", "newbie", "newbie2"].map((n) => person(n)) as [SessionUser, SessionUser, SessionUser, SessionUser, SessionUser];
const MOD = person("mia", { moderator: true });
const headers = { host: "storm.test", origin: "https://storm.test" };

const clearSky = (at: number): EchoField => ({ at, radiusKm: 110, size: 50, dbz: new Int8Array(2500).fill(-99) });
const storm = (extra: Partial<StormCell> = {}): StormCell =>
  ({ id: "TLX-A0", radar: "TLX", stormId: "A0", lat: 35.2226, lon: -97.52, time: new Date().toISOString(), hailProb: 90, severeHailProb: 60, maxHailIn: 1.5, meso: 8, tvs: "TVS", vil: 50, maxDbz: 64, topKft: 45, motion: null, ...extra }) as StormCell;

/** Nothing on radar and everything answering, unless said otherwise. */
function weather(extra: Record<string, unknown> = {}) {
  sky.now = {
    cells: () => [],
    warnings: () => [],
    warningsAt: () => [],
    officials: () => [],
    echo: (_: unknown, at: number) => clearSky(at),
    lightning: () => null,
    stations: () => [],
    ...extra,
  };
}

async function report(user: SessionUser, category: string, extra: Record<string, string> = {}) {
  session.user = user;
  const form = new FormData();
  for (const [k, v] of Object.entries({ body: `${category} near Norman`, category, severity: "2", lat: "35.2226", lon: "-97.4395", ...extra })) form.set(k, v);
  const res = await reports.POST(new Request("https://storm.test/api/posts", { method: "POST", headers, body: form }));
  return ((await res.json()) as { id: string }).id;
}
const settleAfter = async () => {
  for (const fn of session.after.splice(0)) await fn();
};
async function posted(user: SessionUser, category: string, extra: Record<string, string> = {}) {
  const id = await report(user, category, extra);
  await settleAfter();
  return id;
}
async function feed(user: SessionUser | null, query = "", ua = "Mozilla/5.0") {
  session.user = user;
  const res = await reports.GET(new Request(`https://storm.test/api/posts${query}`, { headers: { "user-agent": ua } }));
  session.after.length = 0;
  return ((await res.json()) as { posts: PostDto[] }).posts;
}
const NEARBY = "?sort=nearby&lat=35.2&lon=-97.4&radiusKm=80";
const ANDROID = "StormCentral/0.4 (github.com/KingCreeper531/StormCentral)";
const checkOf = async (id: string) => (await feed(null)).find((p) => p.id === id)?.check;
async function queue() {
  session.user = MOD;
  return ((await (await moderation.GET()).json()) as { items: QueueItemDto[] }).items;
}
async function confirm(user: SessionUser, id: string) {
  session.user = user;
  const res = await verify.POST(new Request(`https://storm.test/api/posts/${id}/verify`, { method: "POST", headers }), { params: Promise.resolve({ id }) });
  await settleAfter();
  return res.status;
}
const later = async (id: string, minutes: number) => {
  const db = await getDb();
  const [p] = await db.select({ at: posts.createdAt }).from(posts).where(eq(posts.id, id));
  await db.update(posts).set({ createdAt: p!.at - minutes * MIN }).where(eq(posts.id, id));
  await db.update(reportChecks).set({ checkedAt: Date.now() - minutes * MIN }).where(eq(reportChecks.postId, id));
};

beforeAll(async () => {
  const db = await getDb();
  for (const u of [ANA, BEN, CAM, MOD, NEW, NEW2]) await db.insert(users).values({ id: u.id, username: u.username, email: `${u.username}@example.com`, displayName: u.displayName, passwordHash: "x", avatarHue: 1, createdAt: Date.now() - (u === NEW || u === NEW2 ? 0 : 400 * DAY) });
});
beforeEach(async () => {
  weather();
  mping.sendPostToMping.mockClear();
  session.after.length = 0;
  const db = await getDb();
  for (const p of await db.select({ id: posts.id }).from(posts)) await deletePost(p.id, null);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("the info checker, the whole way through", () => {
  it("never makes the writer wait, and fails without a trace on the post", async () => {
    weather({ cells: () => new Promise(() => {}), echo: () => Promise.reject(new Error("down")), warnings: () => Promise.reject(new Error("down")), officials: () => Promise.reject(new Error("down")) });
    const started = Date.now();
    const id = await report(ANA, "hail");
    expect(Date.now() - started).toBeLessThan(1500);
    expect((await feed(BEN))[0]).toMatchObject({ id });
    expect(await checkOf(id)).toBeUndefined();
  });

  it("says what a report matches", async () => {
    weather({ cells: () => [storm()] });
    const id = await posted(ANA, "tornado");
    const check = (await checkOf(id))!;
    expect(check.level).toBe("fits");
    // Measured from the rounded position everybody sees.
    expect(check.reasons[0]).toMatchObject({ kind: "rotation", km: 7.3, deg: 272 });
    expect(await queue()).toEqual([]);
  });

  it("has nothing to say about a sky photo", async () => {
    const id = await posted(ANA, "sky");
    expect(await checkOf(id)).toBeUndefined();
    expect(await (await getDb()).select().from(reportChecks)).toEqual([]);
  });

  it("shows what doesn't fit to the moderators, keeps it up, and out of the background alerts", async () => {
    const id = await posted(ANA, "hail");
    expect((await checkOf(id))?.level).toBe("misfit");
    expect((await feed(BEN))[0]).toMatchObject({ id, hidden: false });
    expect((await queue()).map((i) => [i.id, i.auto.map((a) => a.reason)])).toEqual([[id, ["misfit"]]]);
    expect(await feed(null, NEARBY)).toHaveLength(1);
    expect(await feed(null, NEARBY, ANDROID)).toHaveLength(0);
  });

  it("gives Android's background check a tornado at once, and hail once it has been looked at", async () => {
    const tornado = await report(ANA, "tornado");
    const hail = await report(BEN, "hail");
    expect((await feed(null, NEARBY, ANDROID)).map((p) => p.id)).toEqual([tornado]);
    weather({ cells: () => [storm()] });
    await checks.checkNewPost(hail);
    expect((await feed(null, NEARBY, ANDROID)).map((p) => p.id)).toEqual([hail, tornado]);
  });

  it("holds nothing against a report once a person confirms it, but not a new account", async () => {
    const id = await posted(ANA, "hail");
    expect(await confirm(NEW, id)).toBe(200);
    expect((await checkOf(id))?.level).toBe("misfit");
    expect(await confirm(BEN, id)).toBe(200);
    expect(await checkOf(id)).toMatchObject({ level: "unconfirmed", reasons: [{ kind: "no-storm" }, { kind: "cleared" }] });
    expect(await queue()).toEqual([]);
    expect(await feed(null, NEARBY, ANDROID)).toHaveLength(1);
    // Looking again finds the same empty sky, and the person's word stands.
    await later(id, 10);
    expect(await checks.recheckReports()).toBe(1);
    expect((await checkOf(id))?.level).toBe("unconfirmed");
  });

  it("holds nothing against a report a moderator let through", async () => {
    const id = await posted(ANA, "hail");
    session.user = MOD;
    const res = await moderation.POST(new Request("https://storm.test/api/moderation", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ action: "keep", type: "post", id }) }));
    expect(res.status).toBe(200);
    expect((await checkOf(id))?.level).toBe("unconfirmed");
    expect(await queue()).toEqual([]);
    await later(id, 10);
    await checks.recheckReports();
    expect(await queue()).toEqual([]);
  });

  it("finds the storm that shows up later, and keeps what fitted", async () => {
    weather({ echo: () => null });
    const id = await posted(ANA, "hail");
    expect((await checkOf(id))?.level).toBe("unconfirmed");
    expect(await checks.recheckReports()).toBe(0); // looked at a moment ago
    await later(id, 6);
    weather({ cells: () => [storm()] });
    expect(await checks.recheckReports()).toBe(1);
    expect((await checkOf(id))?.level).toBe("fits");
    await later(id, 6);
    weather();
    expect(await checks.recheckReports()).toBe(0);
    expect((await checkOf(id))?.level).toBe("fits");
  });

  it("looks again within six minutes, whenever the last round was", async () => {
    const start = Date.now() + 60 * MIN;
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    try {
      expect(await checks.maybeRecheckReports()).toBe(0);
      vi.setSystemTime(start + MIN);
      const id = await posted(ANA, "hail");
      // Too soon for this one, and that round doesn't use up the turn.
      vi.setSystemTime(start + 5 * MIN + 1000);
      expect(await checks.maybeRecheckReports()).toBe(0);
      weather({ cells: () => [storm({ time: new Date(start).toISOString() })] });
      vi.setSystemTime(start + 6 * MIN + 2000);
      expect(await checks.maybeRecheckReports()).toBe(1);
      expect((await checkOf(id))?.level).toBe("fits");
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes the moderators' entry when a storm turns up after all", async () => {
    const id = await posted(ANA, "hail");
    expect(await queue()).toHaveLength(1);
    await later(id, 6);
    weather({ cells: () => [storm()] });
    await checks.recheckReports();
    expect(await queue()).toEqual([]);
    expect((await checkOf(id))?.level).toBe("fits");
  });

  it("stops looking after an hour and a half, and leaves older reports alone", async () => {
    const id = await posted(ANA, "wind");
    await later(id, 100);
    expect(await checks.recheckReports()).toBe(0);
    await (await getDb()).delete(reportChecks);
    expect(await checks.recheckReports()).toBe(0);
    expect(await checkOf(id)).toBeUndefined();
  });

  it("doesn't let one person, or new accounts, confirm each other", async () => {
    await posted(ANA, "wind");
    await posted(ANA, "wind", { body: "more wind damage" });
    await posted(NEW, "wind", { body: "wind here as well" });
    const id = await posted(NEW2, "wind", { body: "trees down on my street" });
    // Only Ana counts, once: one person isn't enough.
    expect((await checkOf(id))?.level).toBe("unconfirmed");
    const last = (await posted(BEN, "wind"), await posted(CAM, "wind"));
    expect(await checkOf(last)).toMatchObject({ level: "fits", reasons: [{ kind: "people", n: 2 }] });
  });

  it("sends mPING what fits or can't be told, and the rest once a person confirms it", async () => {
    weather({ cells: () => [storm()] });
    const fits = await posted(ANA, "hail", { mping: "1.00" });
    expect(mping.sendPostToMping.mock.calls.map((c) => c[0])).toEqual([fits]);
    weather({ cells: () => null });
    const unsure = await posted(BEN, "hail", { mping: "1.00" });
    expect(mping.sendPostToMping).toHaveBeenLastCalledWith(unsure, expect.objectContaining({ option: "1.00", category: "hail" }));
    mping.sendPostToMping.mockClear();
    weather();
    // The two others nearby would back it up: somewhere else.
    const far = { lat: "36.7", lon: "-98.4" };
    const misfit = await posted(CAM, "hail", { mping: "2.00", ...far });
    expect((await checkOf(misfit))?.level).toBe("misfit");
    expect(mping.sendPostToMping).not.toHaveBeenCalled();
    await confirm(ANA, misfit);
    expect(mping.sendPostToMping.mock.calls).toEqual([[misfit, expect.objectContaining({ option: "2.00" })]]);
    // Once.
    await later(misfit, 10);
    weather({ cells: () => [storm({ lat: 36.7, lon: -98.4 })] });
    await checks.recheckReports();
    expect((await checkOf(misfit))?.level).toBe("fits");
    expect(mping.sendPostToMping).toHaveBeenCalledTimes(1);
  });

  it("goes with the report when it is deleted", async () => {
    const id = await posted(ANA, "hail");
    await deletePost(id, null);
    expect(await (await getDb()).select().from(reportChecks)).toEqual([]);
    expect(await queue()).toEqual([]);
  });
});
