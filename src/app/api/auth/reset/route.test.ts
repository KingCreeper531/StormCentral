import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// The real routes over a throwaway database, with each browser's cookies.
const dir = mkdtempSync(path.join(tmpdir(), "sc-reset-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Jar = Map<string, string>;
const browser = vi.hoisted(() => ({ now: null as unknown as { getStore(): Map<string, string> | undefined; run<T>(jar: Map<string, string>, f: () => T): T } }));
const { AsyncLocalStorage } = await import("node:async_hooks");
browser.now = new AsyncLocalStorage<Jar>();
vi.mock("next/headers", () => ({
  cookies: async () => {
    const jar = browser.now.getStore()!;
    return { get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined), set: (n: string, v: string) => jar.set(n, v), delete: (n: string) => jar.delete(n) };
  },
}));

/** What the next check or hashing of a password waits for, so that something else can happen meanwhile. */
const holds: { what: string; until: Promise<void>; reached: () => void }[] = [];
const held = async (what: string) => {
  const at = holds.findIndex((h) => h.what === what);
  if (at < 0) return;
  const [h] = holds.splice(at, 1);
  h!.reached();
  await h!.until;
};
/** Stops the next one there: `there` once it is, and `go` lets it on. */
function hold(what: string) {
  let go = () => {};
  let reached = () => {};
  const until = new Promise<void>((ok) => (go = ok));
  const there = new Promise<void>((ok) => (reached = ok));
  holds.push({ what, until, reached });
  return { there, go };
}
let salt = 0;
vi.mock("@/lib/auth/password", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/password")>()),
  hashPassword: async (p: string) => (await held(`hash ${p}`), `${p}$${++salt}`),
  verifyPassword: async (p: string, h: string) => {
    const right = h.split("$")[0] === p;
    await held(`check ${p}`);
    return right;
  },
  verifyAgainstDummy: async () => false,
}));

const register = await import("../register/route");
const login = await import("../login/route");
const reset = await import("./route");
const password = await import("../password/route");
const { createResetToken } = await import("@/lib/auth/reset");
const { getSessionUser } = await import("@/lib/auth/session");
const { getDb } = await import("@/lib/db/client");
const { users, passwordResets } = await import("@/lib/db/schema");

let visitor = 0;
type Route = { POST: (req: Request) => Promise<Response> };
/** One browser: asks, and knows who it is. */
function visit(jar: Jar = new Map()) {
  const ip = `203.0.113.${++visitor % 250}`;
  return {
    ask: (route: Route, body: object) =>
      browser.now.run(jar, async () => (await route.POST(new Request("https://storm.test/api", { method: "POST", headers: { host: "storm.test", origin: "https://storm.test", "x-forwarded-for": ip, "content-type": "application/json" }, body: JSON.stringify(body) }))).status),
    who: () => browser.now.run(jar, async () => (await getSessionUser())?.username ?? null),
  };
}
const OLD = "the old password";
const NEW = "the owner's new one";
let n = 0;
let name = "";
let id = "";
let squatter: ReturnType<typeof visit>;
beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  holds.length = 0;
  name = `kim${++n}`;
  squatter = visit();
  expect(await squatter.ask(register, { username: name, email: `${name}@example.com`, password: OLD })).toBe(201);
  id = (await (await getDb()).select({ id: users.id }).from(users).where(eq(users.username, name)))[0]!.id;
});
const signsIn = async (pw: string) => (await visit().ask(login, { identifier: name, password: pw })) === 200;

describe("a link for a new password", () => {
  it("signs in where it's used, and out everywhere else", async () => {
    const owner = visit();
    expect(await owner.ask(reset, { token: await createResetToken(id), password: NEW })).toBe(200);
    expect([await owner.who(), await squatter.who(), await signsIn(OLD), await signsIn(NEW)]).toEqual([name, null, false, true]);
  });

  it("works once, also when it's used twice at the same moment", async () => {
    for (let i = 0; i < 10; i++) {
      const token = await createResetToken(id);
      const got = await Promise.all([visit().ask(reset, { token, password: `first of the two ${i}` }), visit().ask(reset, { token, password: `second of the two ${i}` })]);
      expect(got.sort()).toEqual([200, 400]);
    }
  });

  it("doesn't work once it has run out, nor after another one was used", async () => {
    const late = await createResetToken(id);
    await (await getDb()).update(passwordResets).set({ expiresAt: Date.now() - 1 });
    expect(await visit().ask(reset, { token: late, password: NEW })).toBe(400);
    const db = await getDb();
    const first = await createResetToken(id);
    const [kept] = await db.select().from(passwordResets).where(eq(passwordResets.userId, id));
    const second = await createResetToken(id);
    await db.insert(passwordResets).values(kept!); // both asked for at the same moment
    expect(await visit().ask(reset, { token: second, password: NEW })).toBe(200);
    expect(await visit().ask(reset, { token: first, password: "too late" })).toBe(400);
  });

  it("can't be stopped by somebody who knows the password and changes it again and again", async () => {
    let known = OLD;
    let link = "";
    for (let i = 0; i < 3; i++) {
      link = await createResetToken(id);
      expect(await squatter.ask(password, { current: known, password: `the thief's ${i}` })).toBe(200);
      known = `the thief's ${i}`;
      if (i < 2) continue;
      const owner = visit();
      expect(await owner.ask(reset, { token: link, password: NEW })).toBe(200);
      expect([await owner.who(), await squatter.who(), await signsIn(known), await signsIn(NEW)]).toEqual([name, null, false, true]);
    }
  });

  it("works after a change in Settings: the one that was mailed before it", async () => {
    const link = await createResetToken(id);
    for (const [current, next] of [[OLD, "the thief's 1"], ["the thief's 1", "the thief's 2"], ["the thief's 2", "the thief's 3"]] as const) expect(await squatter.ask(password, { current, password: next })).toBe(200);
    const owner = visit();
    expect(await owner.ask(reset, { token: link, password: NEW })).toBe(200);
    expect([await owner.who(), await squatter.who(), await signsIn("the thief's 3")]).toEqual([name, null, false]);
  });
});

describe("what was under way with the old password when it's reset", () => {
  it("doesn't sign in", async () => {
    const [checking, late] = [hold(`check ${OLD}`), visit()];
    const answer = late.ask(login, { identifier: name, password: OLD });
    await checking.there;
    const owner = visit();
    expect(await owner.ask(reset, { token: await createResetToken(id), password: NEW })).toBe(200);
    checking.go();
    expect([await answer, await late.who(), await owner.who()]).toEqual([401, null, name]);
  });

  it("doesn't sign in by sending the registration once more either", async () => {
    const [checking, late] = [hold(`check ${OLD}`), visit()];
    const answer = late.ask(register, { username: name, email: `${name}@example.com`, password: OLD });
    await checking.there;
    const owner = visit();
    expect(await owner.ask(reset, { token: await createResetToken(id), password: NEW })).toBe(200);
    checking.go();
    expect([await answer, await late.who(), await owner.who()]).toEqual([409, null, name]);
  });

  it.each(["check", "hash"])("doesn't put its own password over the new one, nor sign the owner out (held at the %s)", async (at) => {
    const theirs = hold(at === "check" ? `check ${OLD}` : "hash the squatter's");
    const answer = squatter.ask(password, { current: OLD, password: "the squatter's" });
    await theirs.there;
    const owner = visit();
    expect(await owner.ask(reset, { token: await createResetToken(id), password: NEW })).toBe(200);
    theirs.go();
    expect(await answer).toBe(409);
    expect([await owner.who(), await squatter.who(), await signsIn(NEW), await signsIn("the squatter's")]).toEqual([name, null, true, false]);
  });

  it("is over too when it came first and the reset was already under way", async () => {
    const owners = hold(`hash ${NEW}`);
    const owner = visit();
    const answer = owner.ask(reset, { token: await createResetToken(id), password: NEW });
    await owners.there;
    expect(await squatter.ask(password, { current: OLD, password: "the squatter's" })).toBe(200);
    const another = visit();
    expect(await another.ask(login, { identifier: name, password: "the squatter's" })).toBe(200);
    owners.go();
    expect([await answer, await owner.who(), await squatter.who(), await another.who()]).toEqual([200, name, null, null]);
    expect([await signsIn(NEW), await signsIn("the squatter's")]).toEqual([true, false]);
  });

  it("two changes at once: one of them counts, and the other is told", async () => {
    const other = visit();
    expect(await other.ask(login, { identifier: name, password: OLD })).toBe(200);
    const got = await Promise.all([squatter.ask(password, { current: OLD, password: "one of the two" }), other.ask(password, { current: OLD, password: "the other of the two" })]);
    expect(got.sort()).toEqual([200, 409]);
    expect([await signsIn("one of the two"), await signsIn("the other of the two")].filter(Boolean)).toHaveLength(1);
  });
});
