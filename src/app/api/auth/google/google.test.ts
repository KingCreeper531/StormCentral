import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// A throwaway database, a browser's cookies, and a stand-in for Google's two addresses.
const dir = mkdtempSync(path.join(tmpdir(), "sc-google-"));
Object.assign(process.env, { DATABASE_URL: `file:${path.join(dir, "t.db")}`, PUBLIC_SITE_URL: "https://storm.test", GOOGLE_CLIENT_ID: "us", GOOGLE_CLIENT_SECRET: "our secret", MODERATORS: "boss", SMTP_URL: "smtp://x" });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let jar = new Map<string, string>();
const cookies = {
  get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
  set: (name: string, value: string, o: { maxAge?: number }) => (o.maxAge === 0 ? jar.delete(name) : jar.set(name, value)),
  delete: (name: string) => jar.delete(name),
};
vi.mock("next/headers", () => ({ cookies: async () => cookies }));
// Quick, and still tells one password from another.
vi.mock("@/lib/auth/password", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/password")>()),
  hashPassword: async (p: string) => `hash of ${p}`,
  verifyPassword: async (p: string, h: string) => h === `hash of ${p}`,
  verifyAgainstDummy: async () => false,
}));
const mails: { to: string; subject: string; text: string }[] = [];
vi.mock("@/lib/server/mailer", async (orig) => ({ ...(await orig<typeof import("@/lib/server/mailer")>()), sendMail: async (m: { to: string; subject: string; text: string }) => void mails.push(m) }));

const start = await import("./route");
const callback = await import("./callback/route");
const pending = await import("./pending/route");
const finish = await import("./finish/route");
const app = await import("./app/route");
const digitsPage = await import("./code/route");
const join = await import("./join/route");
const register = await import("../register/route");
const login = await import("../login/route");
const forgot = await import("../forgot/route");
const reset = await import("../reset/route");
const password = await import("../password/route");
const me = await import("../me/route");
const account = await import("../../account/route");
const { getDb } = await import("@/lib/db/client");
const { identities, sessions, users } = await import("@/lib/db/schema");

let visitor = 0;
const ask = (body?: unknown, method = "POST", origin = "https://storm.test") =>
  new Request("https://storm.test/api", { method, headers: { host: "storm.test", origin, "x-forwarded-for": `198.51.100.${visitor}`, "content-type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }) });
const who = async () => ((await (await me.GET()).json()) as { user: { username: string } | null }).user?.username ?? null;

type Claims = Record<string, unknown>;
const token = (claims: Claims) => `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x`;
/** What the stand-in was asked at its second address. */
let asked: URLSearchParams | null = null;
let answer: (claims: Claims) => Response = (claims) => Response.json({ id_token: token(claims) });
/** Goes to Google and comes back as somebody. `twist` spoils what comes back. */
async function google(person: Claims, { to = {}, twist = {}, claims = {}, code = "a-code" }: { to?: object; twist?: Record<string, string>; claims?: Claims; code?: string } = {}) {
  const res = await start.POST(ask(to));
  expect(res.status).toBe(200);
  const url = new URL(((await res.json()) as { url: string }).url);
  const q = url.searchParams;
  const sec = Math.floor(Date.now() / 1000);
  vi.stubGlobal("fetch", async (at: string, init: RequestInit) => {
    expect(at).toBe("https://oauth2.googleapis.com/token");
    asked = init.body as URLSearchParams;
    return answer({ iss: "https://accounts.google.com", aud: "us", azp: "us", exp: sec + 3600, iat: sec, nonce: q.get("nonce"), email_verified: true, ...person, ...claims });
  });
  const back = new URLSearchParams({ state: q.get("state")!, code, ...twist });
  const out = await callback.GET(new Request(`https://storm.test/api/auth/google/callback?${back}`, { headers: { "x-forwarded-for": `198.51.100.${visitor}` } }));
  vi.unstubAllGlobals();
  expect(out.status).toBe(303);
  return { url, to: out.headers.get("location")! };
}
const jamie = { sub: "g-jamie", email: "Jamie@Example.com" };

beforeEach(async () => {
  jar = new Map();
  visitor++;
  mails.length = 0;
  asked = null;
  answer = (claims) => Response.json({ id_token: token(claims) });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const db = await getDb();
  await db.delete(identities);
  await db.delete(sessions);
  await db.delete(users);
});
const signUp = async (username: string, email: string, pw = "their password") => expect((await register.POST(ask({ username, email, password: pw }))).status).toBe(201);
/** The link in the last mail; mails go out after the answer. */
const mailedLink = async () => vi.waitFor(() => /reset-password\?token=([\w-]+)/.exec(mails.map((m) => m.text).join())![1]!);
const signOut = () => (jar = new Map());

describe("signing in with Google", () => {
  it("asks Google for no more than it needs, and keeps what it has to know in a cookie", async () => {
    const { url } = await google(jamie);
    const q = Object.fromEntries(url.searchParams);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(q).toMatchObject({ response_type: "code", client_id: "us", redirect_uri: "https://storm.test/api/auth/google/callback", scope: "openid email", code_challenge_method: "S256" });
    expect(url.href).not.toContain("secret");
    const { createHash } = await import("node:crypto");
    expect(createHash("sha256").update(asked!.get("code_verifier")!).digest("base64url")).toBe(q.code_challenge);
    expect(asked!.get("redirect_uri")).toBe(q.redirect_uri);
  });

  it("lets somebody new choose their name, and knows them the next time by Google's number, whatever their address is then", async () => {
    expect((await google(jamie, { to: { next: "/community" } })).to).toBe("/login?step=google");
    expect(await who()).toBeNull();
    expect(await (await pending.GET()).json()).toEqual({ pending: { email: "jamie@example.com", known: false, next: "/community" } });
    expect((await finish.POST(ask({ username: "boss" }))).status).toBe(409);
    expect((await finish.POST(ask({ username: "a b" }))).status).toBe(400);
    const made = await finish.POST(ask({ username: "jamie_ok" }));
    expect([made.status, ((await made.json()) as { next: string }).next, await who()]).toEqual([201, "/community", "jamie_ok"]);
    expect(await (await pending.GET()).json()).toEqual({ pending: null });
    expect((await finish.POST(ask({ username: "second" }))).status).toBe(410);

    signOut();
    expect((await google({ sub: "g-jamie", email: "new@example.com", email_verified: false }, { to: { next: "/news" } })).to).toBe("/news");
    expect(await who()).toBe("jamie_ok");
    // No password: none opens it, an empty one neither.
    signOut();
    for (const pw of ["", " ", "x"]) expect((await login.POST(ask({ identifier: "jamie_ok", password: pw }))).status).toBeGreaterThanOrEqual(400);
    expect(await who()).toBeNull();
  });

  it.each([
    ["another state", { twist: { state: "made-up" } }, "late"],
    ["no code", { twist: { code: "" } }, "google"],
    ["another provider's answer", { twist: { iss: "https://evil.test" } }, "late"],
    ["another nonce", { claims: { nonce: "from another visit" } }, "google"],
    ["another site's token", { claims: { aud: "them" } }, "google"],
    ["one for several sites", { claims: { aud: ["us", "them"] } }, "google"],
    ["one asked for by another site", { claims: { azp: "them" } }, "google"],
    ["another issuer", { claims: { iss: "https://evil.test" } }, "google"],
    ["one that has run out", { claims: { exp: 1_700_000_000 } }, "google"],
    ["one from the future", { claims: { iat: 9_000_000_000 } }, "google"],
    ["an address Google hasn't confirmed", { claims: { email_verified: false } }, "unconfirmed"],
    ["no word on whether it has", { claims: { email_verified: undefined } }, "unconfirmed"],
    ["no address", { claims: { email: undefined } }, "unconfirmed"],
    ["a no", { twist: { error: "access_denied" } }, "cancelled"],
  ])("refuses %s", async (_, how, word) => {
    expect((await google(jamie, how)).to).toBe(`/login?problem=${word}`);
    expect(await who()).toBeNull();
    expect(await (await pending.GET()).json()).toEqual({ pending: null });
  });

  it("isn't stopped by a link from somewhere else while it's under way", async () => {
    await start.POST(ask({}));
    const kept = jar.get("sc_google");
    const foreign = await callback.GET(new Request("https://storm.test/api/auth/google/callback?state=made-up&code=x"));
    expect(foreign.headers.get("location")).toBe("/login?problem=late");
    expect(jar.get("sc_google")).toBe(kept);
  });

  it("takes an answer once, and only in the browser that asked", async () => {
    const res = await start.POST(ask({}));
    const state = new URL(((await res.json()) as { url: string }).url).searchParams.get("state")!;
    const back = () => callback.GET(new Request(`https://storm.test/api/auth/google/callback?state=${state}&code=x`));
    const mine = jar;
    signOut(); // somebody else, sent the link
    expect((await back()).headers.get("location")).toBe("/login?problem=late");
    jar = mine;
    vi.stubGlobal("fetch", async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
    expect((await back()).headers.get("location")).toBe("/login?problem=google");
    expect((await back()).headers.get("location")).toBe("/login?problem=late");
    vi.unstubAllGlobals();
  });

  it("says when our keys are wrong, and when Google doesn't answer, without writing down the code or the secret", async () => {
    answer = () => Response.json({ error: "invalid_client", error_description: "a-code our secret" }, { status: 401 });
    expect((await google(jamie, { to: { next: "/news" } })).to).toBe("/login?problem=setup&next=%2Fnews");
    answer = () => {
      throw new TypeError("fetch failed");
    };
    expect((await google(jamie)).to).toBe("/login?problem=google");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/a-code|our secret|example\.com/i);
  });

  it("is off without its keys or our own address, and starts only on that address, from our own page", async () => {
    const without = async (key: string) => {
      const was = process.env[key];
      delete process.env[key];
      const { status } = await start.POST(ask({}));
      process.env[key] = was;
      return status;
    };
    for (const key of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "PUBLIC_SITE_URL"]) expect(await without(key)).toBe(503);
    expect((await start.POST(ask({}, "POST", "https://evil.test"))).status).toBe(403);
    const mirror = new Request("https://mirror.test/api", { method: "POST", headers: { host: "mirror.test", origin: "https://mirror.test" }, body: "{}" });
    expect((await start.POST(mirror)).status).toBe(409);
    expect((await google(jamie, { to: { next: "//evil.test" } })).to).toBe("/login?step=google");
    expect(((await (await pending.GET()).json()) as { pending: { next: string } }).pending.next).toBe("/");
  });
});

describe("an address that has an account already", () => {
  it("never opens it by itself: it takes that account's password, once", async () => {
    await signUp("jamie_old", "jamie@example.com");
    signOut();
    expect((await google(jamie, { to: { next: "/news" } })).to).toBe("/login?step=google");
    expect([await who(), ((await (await pending.GET()).json()) as { pending: { known: boolean } }).pending.known]).toEqual([null, true]);
    expect((await finish.POST(ask({ username: "another" }))).status).toBe(409);
    expect((await join.POST(ask({ password: "a guess" }))).status).toBe(401);
    expect(await who()).toBeNull();
    const ok = await join.POST(ask({ password: "their password" }));
    expect([ok.status, ((await ok.json()) as { next: string }).next, await who()]).toEqual([200, "/news", "jamie_old"]);
    signOut();
    await google(jamie);
    expect(await who()).toBe("jamie_old");
    signOut();
    expect((await login.POST(ask({ identifier: "jamie_old", password: "their password" }))).status).toBe(200);
  });

  it("is opened by a new password through our mail, which ends the password, Google and sessions from before", async () => {
    await signUp("first_one", "jamie@example.com", "the first_one's");
    const earlier = { sub: "g-first_one", email: "first_one@example.com" };
    expect((await google(earlier, { to: { why: "join", password: "the first_one's", next: "/settings" } })).to).toBe("/settings?google=joined");
    const theirs = jar;

    // Comes with Google, without the password, and gets a mail.
    visitor++;
    signOut();
    await google(jamie, { to: { next: "/news" } });
    expect((await forgot.POST(ask({ email: "jamie@example.com" }))).status).toBe(200);
    const link = await mailedLink();
    const done = await reset.POST(ask({ token: link, password: "Jamie's own password" }));
    expect(((await done.json()) as { next: string }).next).toBe("/news");
    expect(await who()).toBe("first_one"); // the account's name, now Jamie's

    jar = theirs;
    expect(await who()).toBeNull();
    expect((await login.POST(ask({ identifier: "first_one", password: "the first_one's" }))).status).toBe(401);
    expect((await google(earlier)).to).toBe("/login?step=google");
    signOut();
    await google(jamie);
    expect(await who()).toBe("first_one");
  });

  it("ends a Google account from before with a new password through our mail", async () => {
    await google({ sub: "g-before", email: "shared@example.com" });
    await finish.POST(ask({ username: "before" }));
    signOut();
    // The same address, with another number of Google's.
    await google({ sub: "g-now", email: "shared@example.com" });
    await forgot.POST(ask({ email: "shared@example.com" }));
    expect((await reset.POST(ask({ token: await mailedLink(), password: "the new person's" }))).status).toBe(200);
    signOut();
    expect((await google({ sub: "g-before", email: "shared@example.com" })).to).toBe("/login?step=google");
    expect(await who()).toBeNull();
    signOut();
    await google({ sub: "g-now", email: "shared@example.com" });
    expect(await who()).toBe("before");
  });

  it("says that Google is out after a new password by mail alone", async () => {
    await google(jamie);
    await finish.POST(ask({ username: "jamie_ok" }));
    signOut();
    await forgot.POST(ask({ email: "jamie@example.com" }));
    expect(await (await reset.POST(ask({ token: await mailedLink(), password: "my first password" }))).json()).toMatchObject({ left: "google" });
    expect((await (await account.GET()).json()) as object).toMatchObject({ ways: { password: true, google: null } });
  });

  it("doesn't join through a new password for an account with another address", async () => {
    await signUp("other", "other@example.com");
    signOut();
    await google(jamie);
    await forgot.POST(ask({ email: "other@example.com" }));
    await reset.POST(ask({ token: await mailedLink(), password: "a new password" }));
    signOut();
    expect((await google(jamie)).to).toBe("/login?step=google");
  });

  it("shares its counter with signing in", async () => {
    await signUp("guessed", "guessed@example.com");
    signOut();
    await google({ sub: "g-3", email: "guessed@example.com" });
    const got = [];
    for (let i = 0; i < 9; i++) got.push((await join.POST(ask({ password: `guess ${i}` }))).status);
    expect(got).toEqual([...Array<number>(8).fill(401), 429]);
    expect((await login.POST(ask({ identifier: "guessed@example.com", password: "their password" }))).status).toBe(429);
  });
});

describe("Google and an account in Settings", () => {
  const ways = async () => ((await (await account.GET()).json()) as { ways: unknown }).ways;

  it("is joined only with the account's password, and opens one account", async () => {
    await signUp("norman", "norman@example.com");
    expect((await start.POST(ask({ why: "join" }))).status).toBe(400);
    expect((await start.POST(ask({ why: "join", password: "wrong" }))).status).toBe(400);
    expect((await google(jamie, { to: { why: "join", password: "their password", next: "/settings?tab=account" } })).to).toBe("/settings?tab=account&google=joined");
    expect(await ways()).toMatchObject({ password: true, google: { email: "jamie@example.com" } });
    expect((await google({ sub: "g-2", email: "b@example.com" }, { to: { why: "join", password: "their password", next: "/settings" } })).to).toBe("/settings?google=taken");
    signOut();
    await signUp("tulsa", "tulsa@example.com");
    expect((await google(jamie, { to: { why: "join", password: "their password", next: "/settings" } })).to).toBe("/settings?google=taken");
    expect(await ways()).toEqual({ password: true, google: null, passkeys: [], paused: false });
  });

  it("isn't joined without the password, whatever the cookie says", async () => {
    await signUp("norman", "norman@example.com");
    const { user } = (await (await me.GET()).json()) as { user: { id: string } };
    const res = await start.POST(ask({ why: "in", next: "/settings" }));
    const state = new URL(((await res.json()) as { url: string }).url).searchParams.get("state")!;
    const [body, seal] = jar.get("sc_google")!.split(".") as [string, string];
    const trip = JSON.parse(Buffer.from(body, "base64url").toString()) as { nonce: string };
    const written = Buffer.from(JSON.stringify({ ...trip, why: "join", user: user.id })).toString("base64url");
    const sec = Date.now() / 1000;
    vi.stubGlobal("fetch", async () => Response.json({ id_token: token({ ...jamie, email_verified: true, iss: "https://accounts.google.com", aud: "us", exp: sec + 60, iat: sec, nonce: trip.nonce }) }));
    for (const forged of [`${written}.${seal}`, written, `${written}.`, Buffer.from(JSON.stringify({ ...trip, why: "join", user: user.id })).toString("base64")]) {
      jar.set("sc_google", forged);
      const out = await callback.GET(new Request(`https://storm.test/api/auth/google/callback?state=${state}&code=x`));
      expect(out.headers.get("location")).toBe("/login?problem=late");
    }
    vi.unstubAllGlobals();
    expect(await ways()).toEqual({ password: true, google: null, passkeys: [], paused: false });
  });

  it("isn't joined any more once the account was taken back in between", async () => {
    await signUp("norman", "norman@example.com");
    const theirs = jar;
    const res = await start.POST(ask({ why: "join", password: "their password", next: "/settings" }));
    const state = new URL(((await res.json()) as { url: string }).url).searchParams.get("state")!;
    const { nonce } = JSON.parse(Buffer.from(jar.get("sc_google")!.split(".")[0]!, "base64url").toString()) as { nonce: string };
    signOut();
    await forgot.POST(ask({ email: "norman@example.com" }));
    await reset.POST(ask({ token: await mailedLink(), password: "the owner's own" }));
    jar = theirs;
    const sec = Date.now() / 1000;
    vi.stubGlobal("fetch", async () => Response.json({ id_token: token({ ...jamie, email_verified: true, iss: "https://accounts.google.com", aud: "us", exp: sec + 60, iat: sec, nonce }) }));
    const out = await callback.GET(new Request(`https://storm.test/api/auth/google/callback?state=${state}&code=x`));
    vi.unstubAllGlobals();
    expect(out.headers.get("location")).toBe("/settings?google=late");
    expect(await (await getDb()).select().from(identities)).toEqual([]);
  });

  it("tells the account's owner by mail when a way in changed, without saying whose Google it was", async () => {
    await signUp("norman", "norman@example.com");
    await google(jamie, { to: { why: "join", password: "their password", next: "/settings" } });
    await vi.waitFor(() => expect(mails).toHaveLength(1));
    await start.DELETE(ask({ password: "their password" }, "DELETE"));
    await vi.waitFor(() => expect(mails).toHaveLength(2));
    await password.POST(ask({ current: "their password", password: "a different one" }));
    await vi.waitFor(() => expect(mails).toHaveLength(3));
    expect(mails.map((m) => m.to)).toEqual(Array(3).fill("norman@example.com"));
    expect(mails.map((m) => m.text).join()).not.toContain("jamie");
    expect(mails[0]!.text).toMatch(/also be signed in to with Google\.[\s\S]*:\nhttps:\/\/storm\.test\/forgot-password\n/);
  });

  it("tells it in the language of the page it was done on", async () => {
    const lang = "es";
    const told = (n: number) => vi.waitFor(() => expect(mails).toHaveLength(n));
    await signUp("norman", "norman@example.com");
    // The way through Google keeps it, too.
    await google(jamie, { to: { why: "join", password: "their password", next: "/settings", lang } });
    await told(1);
    await start.DELETE(ask({ password: "their password", lang }, "DELETE"));
    await told(2);
    await password.POST(ask({ current: "their password", password: "a different one", lang }));
    await told(3);
    signOut();
    await google({ sub: "g-norman", email: "norman@example.com" });
    await join.POST(ask({ password: "a different one", lang }));
    await told(4);
    await forgot.POST(ask({ email: "norman@example.com", lang }));
    await reset.POST(ask({ token: await mailedLink(), password: "one more of them", lang }));
    await told(6);
    expect(mails.map((m) => m.subject)).toEqual([
      "Se agregó Google a tu cuenta de Storm Central",
      "Se quitó Google de tu cuenta de Storm Central",
      "Se cambió tu contraseña de Storm Central",
      "Se agregó Google a tu cuenta de Storm Central",
      "Elige una contraseña nueva para Storm Central",
      "Se cambió tu contraseña de Storm Central",
    ]);
  });

  it("is named in the mail about a changed password while it still opens the account", async () => {
    await signUp("norman", "norman@example.com");
    await google(jamie, { to: { why: "join", password: "their password", next: "/settings" } });
    await password.POST(ask({ current: "their password", password: "a different one" }));
    await vi.waitFor(() => expect(mails).toHaveLength(2));
    expect(mails[1]!.text).toContain("These can still sign in to it: Google (jamie@example.com).");
  });

  it("ends the sessions elsewhere when it's removed, and not this one", async () => {
    await signUp("jamie_ok", "jamie@example.com");
    const elsewhere = { sub: "g-elsewhere", email: "elsewhere@example.com" };
    await google(elsewhere, { to: { why: "join", password: "their password", next: "/settings" } });
    const mine = jar;
    signOut();
    await google(elsewhere);
    const theirs = jar;
    expect(await who()).toBe("jamie_ok");
    jar = mine;
    expect((await start.DELETE(ask({ password: "their password" }, "DELETE"))).status).toBe(200);
    expect(await who()).toBe("jamie_ok");
    jar = theirs;
    expect(await who()).toBeNull();
  });

  it("isn't joined to whoever is signed in by the time they're back", async () => {
    await signUp("norman", "norman@example.com");
    const res = await start.POST(ask({ why: "join", password: "their password", next: "/settings" }));
    const state = new URL(((await res.json()) as { url: string }).url).searchParams.get("state")!;
    const trip = jar.get("sc_google")!;
    signOut();
    await signUp("tulsa", "tulsa@example.com");
    jar.set("sc_google", trip);
    const nonce = (JSON.parse(Buffer.from(trip.split(".")[0]!, "base64url").toString()) as { nonce: string }).nonce;
    const sec = Date.now() / 1000;
    vi.stubGlobal("fetch", async () => Response.json({ id_token: token({ ...jamie, email_verified: true, iss: "https://accounts.google.com", aud: "us", exp: sec + 60, iat: sec, nonce }) }));
    const out = await callback.GET(new Request(`https://storm.test/api/auth/google/callback?state=${state}&code=x`));
    vi.unstubAllGlobals();
    expect(out.headers.get("location")).toBe("/settings?google=late");
    expect(await ways()).toEqual({ password: true, google: null, passkeys: [], paused: false });
  });

  it("can't be taken away while it's the only way in; with a password it can, and the account without one can get one", async () => {
    await google(jamie);
    await finish.POST(ask({ username: "jamie_ok" }));
    expect((await start.DELETE(ask(undefined, "DELETE"))).status).toBe(409);
    expect((await password.POST(ask({ password: "my first password" }))).status).toBe(200);
    for (const guess of [{}, { password: "a guess" }]) expect((await start.DELETE(ask(guess, "DELETE"))).status).toBe(400);
    expect(await ways()).toMatchObject({ google: { email: "jamie@example.com" } });
    expect((await start.DELETE(ask({ password: "my first password" }, "DELETE"))).status).toBe(200);
    expect(await ways()).toEqual({ password: true, google: null, passkeys: [], paused: false });
    expect((await password.POST(ask({ password: "without the old one" }))).status).toBe(400);
  });

  it("asks an account without a password to sign in once more before it gets one or is deleted", async () => {
    await google(jamie);
    await finish.POST(ask({ username: "jamie_ok" }));
    const db = await getDb();
    const anHourAgo = () => db.update(sessions).set({ createdAt: Date.now() - 3_600_000 });
    await anHourAgo();
    const set = await password.POST(ask({ password: "somebody else's" }));
    expect([set.status, await set.json()]).toEqual([400, { error: "Sign in once more first, to show that it's you.", again: true }]);
    expect((await account.DELETE(ask({ username: "jamie_ok" }, "DELETE"))).status).toBe(400);
    // Somebody else's Google account doesn't count.
    expect((await google({ sub: "g-2", email: "b@example.com" }, { to: { why: "again", next: "/settings" } })).to).toBe("/settings?google=other");
    expect((await account.DELETE(ask({ username: "jamie_ok" }, "DELETE"))).status).toBe(400);
    expect((await google(jamie, { to: { why: "again", next: "/settings" } })).to).toBe("/settings?google=again");
    expect((await account.DELETE(ask({}, "DELETE"))).status).toBe(400);
    expect((await account.DELETE(ask({ username: "@Jamie_OK" }, "DELETE"))).status).toBe(200);
    expect(await db.select().from(identities)).toEqual([]);
    expect(await db.select().from(users).where(eq(users.username, "jamie_ok"))).toEqual([]);
    expect((await google(jamie)).to).toBe("/login?step=google");
  });
});

describe("signing in with Google from one of our apps, where Google is in the device's browser", () => {
  const page = async (res: Response) => (await res.text()).replace(/<style>.*<\/style>/s, "");
  const digitsIn = (html: string) => /class="digits">(\d{3}) (\d{3})</.exec(html)?.slice(1).join("") ?? null;
  /** Begins in the app, and goes through Google in a browser of its own. */
  async function fromApp(person: Claims, { to = {}, twist = {}, ua = "Windows NT 10.0" }: { to?: object; twist?: Record<string, string>; ua?: string } = {}) {
    const url = new URL(((await (await start.POST(ask({ app: true, ...to }))).json()) as { url: string }).url);
    const inApp = jar;
    jar = new Map();
    const q = url.searchParams;
    const sec = Math.floor(Date.now() / 1000);
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      asked = init.body as URLSearchParams;
      return answer({ iss: "https://accounts.google.com", aud: "us", exp: sec + 3600, iat: sec, nonce: q.get("nonce"), email_verified: true, ...person });
    });
    const headers = { "x-forwarded-for": `198.51.100.${visitor}`, "user-agent": ua };
    const back = await callback.GET(new Request(`https://storm.test/api/auth/google/callback?${new URLSearchParams({ state: q.get("state")!, code: "a-code", ...twist })}`, { headers }));
    vi.unstubAllGlobals();
    const html = await page(back.status === 303 ? await digitsPage.GET(new Request("https://storm.test/api/auth/google/code", { headers })) : back);
    const browser = jar;
    jar = inApp;
    return { q, html, browser, digits: digitsIn(html) };
  }
  const type = (code: string) => app.POST(ask({ code }));

  it("gives the browser six digits and no session, and the app the session for them, once", async () => {
    const first = await fromApp(jamie, { to: { next: "/community" } });
    expect(first.digits).toMatch(/^\d{6}$/);
    const { createHash } = await import("node:crypto");
    expect(createHash("sha256").update(asked!.get("code_verifier")!).digest("base64url")).toBe(first.q.get("code_challenge"));
    const other = first.digits === "111111" ? "222222" : "111111";
    expect((await type(other)).status).toBe(401);
    expect((await type("12")).status).toBe(400);
    expect(await (await type(`${first.digits!.slice(0, 3)} ${first.digits!.slice(3)}`)).json()).toEqual({ to: "/login?step=google" });
    expect((await type(first.digits!)).status).toBe(410);
    expect((await finish.POST(ask({ username: "jamie_ok" }))).status).toBe(201);
    expect(await who()).toBe("jamie_ok");
    // The browser only ever showed them.
    jar = first.browser;
    expect([await who(), (await (await pending.GET()).json()) as unknown]).toEqual([null, { pending: null }]);

    signOut();
    const again = await fromApp({ sub: "g-jamie" }, { to: { next: "/news" } });
    expect([await who(), await (await type(again.digits!)).json(), await who()]).toEqual([null, { to: "/news" }, "jamie_ok"]);
  });

  it("is of no use to anybody but the app that began: not to whoever sent the link, nor as another cookie", async () => {
    const { q, digits, browser } = await fromApp(jamie);
    const begun = jar;
    signOut();
    expect((await type(digits!)).status).toBe(410);
    await start.POST(ask({ app: true })); // another app, with a trip of its own
    expect((await type(digits!)).status).toBe(401);
    const id = q.get("state")!.split(".")[1]!;
    for (const guess of [digits!, `${id}.${digits}`, `app.${id}.${digits}`]) {
      jar = new Map([["sc_pending", guess]]);
      expect(await (await pending.GET()).json()).toEqual({ pending: null });
    }
    jar = browser;
    expect((await type(digits!)).status).toBe(410);
    jar = begun;
    expect((await type(digits!)).status).toBe(200);
  });

  it("stops after five wrong tries, the right digits too", async () => {
    const { digits } = await fromApp(jamie);
    for (let n = 0; n < 5; n++) expect((await type(digits === `00000${n}` ? "999999" : `00000${n}`)).status).toBe(401);
    expect((await type(digits!)).status).toBe(410);
    expect(await who()).toBeNull();
  });

  it("says in the browser what went wrong, without digits", async () => {
    const no = async (how: Parameters<typeof fromApp>[1]) => (({ html, digits }) => [/<p>([^<]*)/.exec(html)![1], digits])(await fromApp(jamie, how));
    expect(await no({ twist: { error: "access_denied" } })).toEqual(["You stopped at Google. Nothing was changed.", null]);
    expect(await no({ twist: { iss: "https://evil.test" } })).toEqual(["That took too long. Go back to the app and start again.", null]);
    answer = () => Response.json({ error: "invalid_grant" }, { status: 400 });
    expect(await no({})).toEqual(["Google didn't answer as it should. Go back to the app and try again in a moment.", null]);
    const made = await callback.GET(new Request("https://storm.test/api/auth/google/callback?state=app.made.up&code=x"));
    expect(made.headers.get("location")).toBe("/login?problem=late");
  });

  it("runs out: at Google after 10 minutes, and the digits as long after that", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const state = new URL(((await (await start.POST(ask({ app: true }))).json()) as { url: string }).url).searchParams.get("state")!;
      vi.setSystemTime(Date.now() + 10 * 60_000 + 1);
      expect(await page(await callback.GET(new Request(`https://storm.test/api/auth/google/callback?state=${state}&code=x`)))).toContain("That took too long");
      jar = new Map();
      const { digits } = await fromApp(jamie);
      vi.setSystemTime(Date.now() + 10 * 60_000 + 1);
      expect((await type(digits!)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leads back to the app, with the digits only where the app itself gets them, and is for signing in alone", async () => {
    expect((await fromApp(jamie)).html).toContain('href="stormcentral://signed-in"');
    const android = await fromApp(jamie, { ua: "Mozilla/5.0 (Linux; Android 16; Pixel 9)" });
    expect(android.html).toContain(`href="intent://storm.test/login?step=app&amp;digits=${android.digits}#Intent;scheme=https;package=io.github.kingcreeper531.stormcentral;end"`);
    expect((await fromApp(jamie, { ua: "X11; Linux x86_64" })).html).not.toContain("<a ");
    await signUp("sam", "sam@example.com");
    const url = new URL(((await (await start.POST(ask({ app: true, why: "join", password: "their password" }))).json()) as { url: string }).url);
    expect(url.searchParams.get("state")).not.toMatch(/^app\./);
  });
});
