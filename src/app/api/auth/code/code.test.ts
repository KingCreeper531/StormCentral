import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real routes over a throwaway database, with each browser's cookies and a mailbox.
const dir = mkdtempSync(path.join(tmpdir(), "sc-code-"));
Object.assign(process.env, { DATABASE_URL: `file:${path.join(dir, "t.db")}`, SMTP_URL: "smtp://x", GOOGLE_CLIENT_ID: "us", GOOGLE_CLIENT_SECRET: "s", PUBLIC_SITE_URL: "https://storm.test" });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Jar = Map<string, string>;
const browser = vi.hoisted(() => ({ now: null as unknown as { getStore(): Map<string, string> | undefined; run<T>(jar: Map<string, string>, f: () => T): T } }));
const { AsyncLocalStorage } = await import("node:async_hooks");
browser.now = new AsyncLocalStorage<Jar>();
vi.mock("next/headers", () => ({
  cookies: async () => {
    const jar = browser.now.getStore()!;
    return {
      get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
      set: (n: string, v: string, o: { maxAge?: number }) => (o.maxAge === 0 ? jar.delete(n) : jar.set(n, v)),
      delete: (n: string) => jar.delete(n),
    };
  },
}));
/** What the next hashing or checking of this password waits for. */
let hold: { pw: string; reached: () => void; until: Promise<void> } | null = null;
const held = async (pw: string) => {
  if (hold?.pw !== pw) return;
  const h = hold;
  hold = null;
  h.reached();
  await h.until;
};
let salt = 0;
vi.mock("@/lib/auth/password", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/password")>()),
  hashPassword: async (p: string) => (await held(p), `${p}$${++salt}`),
  verifyPassword: async (p: string, h: string) => {
    const right = h.split("$")[0] === p;
    await held(p);
    return right;
  },
  verifyAgainstDummy: async () => false,
}));
const mails: { to: string; subject: string; text: string }[] = [];
vi.mock("@/lib/server/mailer", async (orig) => ({ ...(await orig<typeof import("@/lib/server/mailer")>()), sendMail: async (m: (typeof mails)[number]) => {
    if (mailboxDown) throw new Error("451 try later");
    mails.push(m);
  },
}));
let mailboxDown = false;

const register = await import("../register/route");
const login = await import("../login/route");
const password = await import("../password/route");
const reset = await import("../reset/route");
const ask = await import("./route");
const check = await import("./check/route");
const keep = await import("./keep/route");
const forgot = await import("../forgot/route");
const ways = await import("../ways/route");
const { MAILS } = await import("@/lib/server/mail-share");
const { createResetToken } = await import("@/lib/auth/reset");
const { joinAccount } = await import("@/lib/auth/identities");
const { setPending } = await import("@/lib/auth/trip");
const { createSession, getSessionUser } = await import("@/lib/auth/session");
const { confirmed } = await import("@/lib/auth/codes");
const { stillOpens } = await import("@/lib/auth/identities");
const { getDb } = await import("@/lib/db/client");
const { identities, sentMails, signInCodes, users } = await import("@/lib/db/schema");

let visitor = 0;
type Route = { POST: (req: Request) => Promise<Response> };
interface Said {
  status: number;
  error?: string;
  waits?: boolean;
  next?: string;
  joined?: boolean;
}
function visit(first = `203.0.${++visitor >> 8}.${visitor & 255}`) {
  let ip = first;
  const jar: Jar = new Map();
  const as = <T,>(f: () => T) => browser.now.run(jar, f);
  const send = (route: Route, body: object, origin = "https://storm.test"): Promise<Said> =>
    as(async () => {
      const res = await route.POST(new Request("https://storm.test/api", { method: "POST", headers: { host: "storm.test", origin, "x-forwarded-for": ip, "content-type": "application/json" }, body: JSON.stringify(body) }));
      return { status: res.status, ...((await res.json()) as object) };
    });
  return { jar, get ip() { return ip; }, on: (other: string) => void (ip = other), as, send, who: () => as(async () => (await getSessionUser())?.username ?? null) };
}
const codes = () => mails.flatMap((m) => /code is (\d{6})\n/.exec(m.text)?.[1] ?? []);
/** Asks, and waits for the mail. */
async function mailed(v: ReturnType<typeof visit>, identifier: string) {
  const before = codes().length;
  expect((await v.send(ask, { identifier })).status).toBe(200);
  await vi.waitFor(() => expect(codes().length).toBe(before + 1));
  return codes().at(-1)!;
}
/** Until what goes on after the answer has surely happened. */
const settled = () => new Promise((ok) => setTimeout(ok, 60));
const wrongOf = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

const OLD = "the old password";
let n = 0;
let name = "";
let id = "";
let maker: ReturnType<typeof visit>;
const account = async () => (await (await getDb()).select().from(users).where(eq(users.id, id)))[0]!;
const signsIn = async (pw: string) => (await visit().send(login, { identifier: name, password: pw })).status;
beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mails.length = 0;
  hold = null;
  // The day's share is counted over all of them.
  await (await getDb()).delete(sentMails);
  name = `kim${++n}`;
  maker = visit();
  expect((await maker.send(register, { username: name, email: `${name}@example.com`, password: OLD })).status).toBe(201);
  id = (await (await getDb()).select({ id: users.id }).from(users).where(eq(users.username, name)))[0]!.id;
});
afterEach(() => vi.useRealTimers());

describe("a sign-in code by email", () => {
  it("goes to the account's address, by its name or its address, and signs in once", async () => {
    for (const identifier of [name, ` ${name.toUpperCase()}@Example.com `]) {
      const v = visit();
      const code = await mailed(v, identifier);
      expect(mails.at(-1)).toMatchObject({ to: `${name}@example.com`, subject: "Your Storm Central sign-in code" });
      expect(mails.at(-1)!.text).toContain("Nobody from Storm Central will ever ask you for this code.");
      // As a mail app copies it.
      expect((await v.send(check, { code: ` ${code.slice(0, 3)} ${code.slice(3)}\n` })).status).toBe(200);
      expect(await v.who()).toBe(name);
      expect((await v.send(check, { code })).status).toBe(410);
    }
  });

  it("isn't in the database, nor of any use with what is", async () => {
    const v = visit();
    const code = await mailed(v, name);
    const { createHash } = await import("node:crypto");
    const [row] = await (await getDb()).select().from(signInCodes).where(eq(signInCodes.userId, id));
    expect(JSON.stringify(row)).not.toContain(code);
    expect(JSON.stringify(row)).not.toContain(v.jar.get("sc_code"));
    expect(row!.codeHash).not.toBe(createHash("sha256").update(code).digest("hex"));
  });

  it("works only in the browser that asked, whoever reads it", async () => {
    const v = visit();
    const code = await mailed(v, name);
    const other = visit();
    expect((await other.send(check, { code })).status).toBe(410);
    await other.send(ask, { identifier: "nobody-at-all" });
    expect((await other.send(check, { code })).status).toBe(401);
    expect((await v.send(check, { code })).status).toBe(200);
  });

  it("works once, also when it's sent twice at the same moment", async () => {
    for (let i = 0; i < 5; i++) {
      const v = visit();
      const code = await mailed(v, name);
      const got = await Promise.all([v.send(check, { code }), v.send(check, { code })]);
      expect(got.map((g) => g.status).sort()).toEqual([200, 410]);
      await (await getDb()).delete(signInCodes);
    }
  });

  it("runs out after ten minutes, and stops working once a newer one was sent to the same browser", async () => {
    const v = visit();
    const code = await mailed(v, name);
    vi.useFakeTimers({ now: Date.now() + 10 * 60_000 + 1, toFake: ["Date"] });
    expect((await v.send(check, { code })).status).toBe(410);
    vi.useRealTimers();
    const old = await mailed(v, name);
    const cookie = v.jar.get("sc_code")!;
    const fresh = await mailed(v, name);
    const elsewhere = visit();
    elsewhere.jar.set("sc_code", cookie);
    expect((await elsewhere.send(check, { code: old })).status).toBe(401);
    expect((await v.send(check, { code: fresh })).status).toBe(200);
  });

  it("goes on working while no newer one comes", async () => {
    const v = visit();
    let code = "";
    for (let i = 0; i < 3; i++) code = await mailed(v, name);
    // The address isn't confirmed: no reserve.
    for (let i = 0; i < 2; i++) expect((await v.send(ask, { identifier: name })).status).toBe(200);
    await settled();
    expect(codes()).toHaveLength(3);
    expect((await v.send(check, { code: codes()[0]! })).status).toBe(401);
    expect((await v.send(check, { code })).status).toBe(200);
  });

  it("goes on working when one is asked for by another name, whether or not there is one", async () => {
    const other = `${name}_other`;
    await visit().send(register, { username: other, email: `${other}@example.com`, password: OLD });
    for (const next of [other, "nobody-at-all"]) {
      const v = visit();
      const code = await mailed(v, name);
      await v.send(ask, { identifier: next });
      await settled();
      expect((await v.send(check, { code })).status).toBe(200);
    }
  });

  it("goes on working when another browser asks for one by the same name", async () => {
    const v = visit();
    const code = await mailed(v, name);
    for (let i = 0; i < 4; i++) await mailed(visit(), name);
    expect((await v.send(check, { code })).status).toBe(200);
    // Each connection has a count of its own.
    const another = visit();
    for (let i = 0; i < 12; i++) await another.send(ask, { identifier: i % 2 ? name : `${name}@example.com` });
    await settled();
    expect((await another.send(ask, { identifier: name })).status).toBe(200);
    await mailed(visit(), name);
  });

  it("goes on working when the mail with a newer one can't be sent", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const v = visit();
    const code = await mailed(v, name);
    mailboxDown = true;
    expect((await v.send(ask, { identifier: name })).status).toBe(200);
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    mailboxDown = false;
    expect((await v.send(check, { code })).status).toBe(200);
    log.mockRestore();
  });

  it("goes on working however often this connection may ask while it lasts, in a cookie that stays small", async () => {
    const v = visit();
    let code = "";
    for (let i = 0; i < 3; i++) code = await mailed(v, name);
    for (let i = 3; i < 20; i++) expect((await v.send(ask, { identifier: name })).status).toBe(200);
    expect((await v.send(ask, { identifier: name })).status).toBe(429);
    await settled();
    expect(codes()).toHaveLength(3);
    expect(v.jar.get("sc_code")!.length).toBeLessThan(1000);
    expect((await v.send(check, { code })).status).toBe(200);
  });

  it("takes a name with the @ it's written with, as the password does", async () => {
    const v = visit();
    expect((await v.send(check, { code: await mailed(v, ` @${name}`) })).status).toBe(200);
    await v.send(keep, { keep: true });
    expect((await visit().send(login, { identifier: `@${name}`, password: OLD })).status).toBe(200);
    expect((await visit().send(ask, { identifier: "@" })).status).toBe(400);
  });

  it("is written in the language the page is read in", async () => {
    await visit().send(ask, { identifier: name, lang: "es" });
    await vi.waitFor(() => expect(mails).toHaveLength(1));
    expect(mails[0]!.subject).toBe("Tu código para entrar a Storm Central");
    expect(mails[0]!.text).toMatch(/Tu código es \d{6}\n/);
    await visit().send(ask, { identifier: name, lang: "xx" });
    await vi.waitFor(() => expect(mails[1]!.subject).toBe("Your Storm Central sign-in code"));
  });

  it("takes five tries, however many come at once", async () => {
    const v = visit();
    const code = await mailed(v, name);
    const got = await Promise.all(Array.from({ length: 12 }, () => v.send(check, { code: wrongOf(code) })));
    expect(got.filter((g) => g.status === 401)).toHaveLength(4);
    expect(got.filter((g) => g.status === 410)).toHaveLength(8);
    expect((await v.send(check, { code })).status).toBe(410);
    const w = visit();
    const again = await mailed(w, name);
    for (let i = 0; i < 4; i++) await w.send(check, { code: wrongOf(again) });
    expect((await w.send(check, { code: again })).status).toBe(200);
  });

  it("doesn't count what isn't six digits, and refuses other sites", async () => {
    const v = visit();
    const code = await mailed(v, name);
    for (const bad of ["", "12345", "1234567", "abc"]) expect((await v.send(check, { code: bad })).status).toBe(400);
    for (const [route, body] of [[ask, { identifier: name }], [check, { code }], [keep, { keep: true }]] as const) expect((await v.send(route, body, "https://evil.test")).status).toBe(403);
    expect((await v.send(check, { code })).status).toBe(200);
  });

  it("answers the same for every name, all the way", async () => {
    const all = async (identifier: string) => {
      const [first, second] = [visit(), visit()];
      const said: unknown[] = [await first.send(ask, { identifier }), await second.send(ask, { identifier })];
      await settled();
      for (let i = 0; i < 6; i++) said.push(await first.send(check, { code: "000000" }));
      for (let i = 0; i < 3; i++) said.push(await first.send(ask, { identifier }));
      return said;
    };
    const [here, nobody] = [await all(name), await all(`not-${name}`)];
    expect(nobody).toEqual(here);
    expect((here.at(-1) as Said).status).toBe(200);
    expect(mails.every((m) => m.to === `${name}@example.com`)).toBe(true);
  });

  it("answers before the name is looked up", async () => {
    const db = await getDb();
    const look = vi.spyOn(db, "select");
    await visit().send(ask, { identifier: name });
    const v = visit();
    look.mockImplementation(() => {
      throw new Error("the database hangs");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await v.send(ask, { identifier: name })).status).toBe(200);
    look.mockRestore();
  });

  it("is sent three times an hour and six a day for one connection, thirty a day in all", async () => {
    const v = visit();
    const hours = async (h: number, who: () => ReturnType<typeof visit>, times: number) => {
      vi.useFakeTimers({ now: Date.now() + h * 3_600_000, toFake: ["Date"] });
      for (let i = 0; i < times; i++) await who().send(ask, { identifier: i % 2 ? name : `${name}@example.com` });
      await settled();
      vi.useRealTimers();
    };
    await hours(0, () => v, 6);
    expect(mails).toHaveLength(3);
    await hours(2, () => v, 6);
    await hours(4, () => v, 6);
    expect(mails).toHaveLength(6);
    await hours(5, visit, 40);
    expect(mails).toHaveLength(30);
  });

  it("has a share of the day's mails, and links for a new password another", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = await getDb();
    await db.delete(sentMails);
    await db.insert(sentMails).values(Array.from({ length: MAILS.code.all }, (_, i) => ({ id: `x${i}`, kind: "code", userId: `u${i}`, unsure: 0, at: Date.now() })));
    expect((await visit().send(ask, { identifier: name })).status).toBe(200);
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    expect(mails).toEqual([]);
    await visit().send(forgot, { email: `${name}@example.com` });
    await vi.waitFor(() => expect(mails.map((m) => m.subject)).toEqual(["Reset your Storm Central password"]));
    await db.delete(sentMails);
    log.mockRestore();
  });

  it("has a reserve, like the links, for browsers that were in the account before", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = await getDb();
    const full = async () => {
      await db.delete(sentMails);
      for (const kind of ["code", "reset"] as const) await db.insert(sentMails).values(Array.from({ length: MAILS[kind].all }, (_, i) => ({ id: `${kind}${i}`, kind, userId: `u${i}`, unsure: 0, at: Date.now() })));
    };
    await full();
    const email = `${name}@example.com`;
    // Only for confirmed addresses.
    await maker.send(ask, { identifier: name });
    await maker.send(forgot, { email });
    await settled();
    expect(mails).toEqual([]);
    await db.update(users).set({ emailConfirmedAt: 1 }).where(eq(users.id, id));
    // Signed out, but it was here.
    maker.jar.delete("sc_session");
    for (let i = 0; i < 3; i++) await maker.send(ask, { identifier: name });
    for (let i = 0; i < 3; i++) await maker.send(forgot, { email });
    await settled();
    expect(mails.map((m) => m.subject)).toEqual([...Array<string>(2).fill("Your Storm Central sign-in code"), ...Array<string>(2).fill("Reset your Storm Central password")]);
    // Only with the account's own mark; the answer is the same for all.
    mails.length = 0;
    const other = visit();
    await other.send(register, { username: `${name}_o`, email: `${name}-o@example.com`, password: OLD });
    const forged = visit();
    forged.jar.set("sc_known", "made.up");
    const said = [];
    for (const v of [other, forged, visit()]) said.push(await v.send(ask, { identifier: name }), await v.send(forgot, { email }));
    await settled();
    expect(mails).toEqual([]);
    expect(said.every((s) => s.status === 200)).toBe(true);
    // The mark doesn't let anybody in, and a reset ends it.
    expect(await maker.who()).toBeNull();
    await visit().send(reset, { token: await createResetToken(id), password: "the owner's own" });
    await settled();
    await full();
    mails.length = 0;
    await maker.send(forgot, { email });
    await settled();
    expect(mails).toEqual([]);
    await db.delete(sentMails);
    log.mockRestore();
  });

  it("doesn't end a link for a new password when somebody asks for another, and one that's used ends them all", async () => {
    const [first, second] = [await createResetToken(id), await createResetToken(id)];
    expect((await visit().send(reset, { token: first, password: "the owner's own" })).status).toBe(200);
    expect((await visit().send(reset, { token: second, password: "another one" })).status).toBe(400);
  });

  it("counts links for a new password by connection too", async () => {
    const another = visit();
    const email = `${name}@example.com`;
    await (await getDb()).update(users).set({ emailConfirmedAt: 1 }).where(eq(users.id, id));
    for (let h = 0; h < 12; h++) {
      vi.useFakeTimers({ now: Date.now() + 3_600_000, toFake: ["Date"] });
      for (let i = 0; i < 4; i++) await another.send(forgot, { email });
      await settled();
    }
    expect(mails).toHaveLength(5);
    // A browser that was here before has the reserve, on whatever connection.
    expect((await another.send(forgot, { email })).status).toBe(200);
    maker.on(another.ip);
    await maker.send(forgot, { email });
    await vi.waitFor(() => expect(mails).toHaveLength(6));
    expect((await visit().send(forgot, { email })).status).toBe(200);
    await vi.waitFor(() => expect(mails).toHaveLength(7));
  });

  it("isn't there where the server can't send mail", async () => {
    vi.stubEnv("SMTP_URL", "");
    expect(await (await ways.GET()).json()).toMatchObject({ code: false });
    expect((await visit().send(ask, { identifier: name })).status).toBe(503);
    vi.unstubAllEnvs();
    expect(await (await ways.GET()).json()).toMatchObject({ code: true });
  });
});

describe("the first code, and the password from before", () => {
  const first = async () => {
    const owner = visit();
    const said = await owner.send(check, { code: await mailed(owner, name) });
    expect(said.status).toBe(200);
    return { owner, said };
  };
  const open = (v: ReturnType<typeof visit>) => v.as(async () => ((await (await keep.GET()).json()) as { waits: unknown }).waits);

  it("signs everybody else out and pauses the password until the owner answers", async () => {
    const { owner, said } = await first();
    expect(said.waits).toBe(true);
    expect([await owner.who(), await maker.who(), await signsIn(OLD)]).toEqual([name, null, 403]);
    expect(await signsIn("a wrong one here")).toBe(401);
    expect(await open(owner)).toEqual({ password: true, passkeys: [], google: null });
    // Left open: asked again with the next one.
    const later = visit();
    expect((await later.send(check, { code: await mailed(later, name) })).waits).toBe(true);
    expect(await owner.who()).toBe(name);
  });

  it("lets them keep it with one press, and isn't asked again", async () => {
    const { owner } = await first();
    expect((await owner.send(keep, { keep: true })).status).toBe(200);
    expect([await signsIn(OLD), await open(owner), await owner.who()]).toEqual([200, null, name]);
    expect((await owner.send(check, { code: await mailed(owner, name) })).waits).toBe(false);
    // From now on a code signs nobody out.
    const more = visit();
    await more.send(check, { code: await mailed(more, name) });
    expect(await owner.who()).toBe(name);
  });

  it("lets them set a new one, which ends the old", async () => {
    const { owner } = await first();
    expect((await owner.send(keep, { password: "short" })).status).toBe(400);
    expect((await owner.send(keep, {})).status).toBe(400);
    expect((await owner.send(keep, { password: "the owner's own", lang: "es" })).status).toBe(200);
    expect([await signsIn(OLD), await signsIn("the owner's own"), await owner.who()]).toEqual([401, 200, name]);
    // Answered: from now on a change takes the password.
    expect((await owner.send(keep, { password: "somebody else's" })).status).toBe(409);
    expect(await signsIn("the owner's own")).toBe(200);
    await vi.waitFor(() => expect(mails.at(-1)!.subject).toBe("Se cambió tu contraseña de Storm Central"));
  });

  it("comes before a change in Settings", async () => {
    const { owner } = await first();
    expect((await owner.send(password, { current: OLD, password: "a different one" })).status).toBe(409);
    expect(await signsIn(OLD)).toBe(403);
  });

  it("asks nobody who isn't signed in, and answers for no other account", async () => {
    await first();
    expect((await visit().send(keep, { keep: true })).status).toBe(401);
    expect((await maker.send(keep, { keep: true })).status).toBe(401);
    expect(await signsIn(OLD)).toBe(403);
  });

  it.each([
    ["signing in", async () => maker.send(login, { identifier: name, password: OLD })],
    ["changing the password", async () => maker.send(password, { current: OLD, password: "the maker's next" })],
  ])("holds for %s that was under way", async (_, act) => {
    let go = () => {};
    const until = new Promise<void>((ok) => (go = ok));
    const there = new Promise<void>((reached) => (hold = { pw: OLD, reached, until }));
    const under = act();
    await there;
    const { owner } = await first();
    go();
    expect((await under).status).toBeGreaterThanOrEqual(400);
    expect([await maker.who(), await signsIn(OLD), await signsIn("the maker's next"), await open(owner)]).toEqual([null, 403, 401, { password: true, passkeys: [], google: null }]);
  });

  it("pauses a Google account with another address too, and ends it with a new password", async () => {
    const theirs = { subject: `g-${name}`, email: "maker@example.com" };
    expect(await joinAccount("google", theirs, id, { passwordHash: (await account()).passwordHash })).toBe(true);
    const comes = () => visit().as(() => createSession(id, stillOpens("google", theirs.subject)));
    expect(await comes()).toBe(true);
    const { owner } = await first();
    expect([await comes(), await open(owner)]).toEqual([false, { password: true, passkeys: [], google: "maker@example.com" }]);
    await owner.send(keep, { password: "the owner's own" });
    expect(await comes()).toBe(false);
    expect(await (await getDb()).select().from(identities).where(eq(identities.userId, id))).toEqual([]);
  });

  it("joins the Google account with the same address that was waiting, which a new password leaves", async () => {
    const owner = visit();
    const mine = { subject: `own-${name}`, email: `${name}@example.com` };
    await owner.as(() => setPending({ provider: "google", ...mine, next: "/community" }));
    const said = await owner.send(check, { code: await mailed(owner, name), lang: "es" });
    expect(said).toMatchObject({ status: 200, next: "/community", joined: true, waits: true });
    await vi.waitFor(() => expect(mails.at(-1)!.subject).toBe("Se agregó Google a tu cuenta de Storm Central"));
    const comes = () => visit().as(() => createSession(id, stillOpens("google", mine.subject)));
    expect(await comes()).toBe(true);
    expect((await owner.send(keep, { password: "the owner's own" })).status).toBe(200);
    expect(await comes()).toBe(true);
  });

  it("joins it once another one is gone from its place", async () => {
    await joinAccount("google", { subject: `m-${name}`, email: "maker@example.com" }, id, { passwordHash: (await account()).passwordHash });
    const owner = visit();
    const mine = { subject: `own-${name}`, email: `${name}@example.com` };
    await owner.as(() => setPending({ provider: "google", ...mine, next: "/" }));
    expect((await owner.send(check, { code: await mailed(owner, name) })).joined).toBeUndefined();
    await owner.send(keep, { password: "the owner's own" });
    expect((await (await getDb()).select().from(identities).where(eq(identities.userId, id))).map((i) => i.subject)).toEqual([mine.subject]);
  });

  it("doesn't join a Google account with another address that was waiting", async () => {
    const owner = visit();
    await owner.as(() => setPending({ provider: "google", subject: `x-${name}`, email: "somebody@example.com", next: "/community" }));
    const said = await owner.send(check, { code: await mailed(owner, name) });
    expect([said.next, said.joined]).toEqual([undefined, undefined]);
    expect(await (await getDb()).select().from(identities).where(eq(identities.userId, id))).toEqual([]);
  });

  it("asks nothing where the address was confirmed before, by a reset link", async () => {
    const owner = visit();
    expect((await owner.send(reset, { token: await createResetToken(id), password: "from the link" })).status).toBe(200);
    const v = visit();
    expect((await v.send(check, { code: await mailed(v, name) })).waits).toBe(false);
    expect([await signsIn("from the link"), await owner.who()]).toEqual([200, name]);
  });

  it("is over with a reset link too", async () => {
    await first();
    const owner = visit();
    const code = await mailed(owner, name);
    expect((await visit().send(reset, { token: await createResetToken(id), password: "from the link" })).status).toBe(200);
    expect([await signsIn("from the link"), (await account()).pausedAt]).toEqual([200, null]);
    expect((await owner.send(check, { code })).status).toBe(410);
  });

  it("only counts an address as confirmed that was", async () => {
    expect(await visit().as(() => createSession(id, confirmed))).toBe(false);
    await first();
    expect(await visit().as(() => createSession(id, confirmed))).toBe(true);
  });
});
