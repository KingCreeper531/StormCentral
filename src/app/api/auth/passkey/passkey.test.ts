import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, isNotNull } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real routes and the real checks over a throwaway database, and a device that really signs.
const dir = mkdtempSync(path.join(tmpdir(), "sc-passkey-"));
const SITE = "https://app.stormcentralwx.com";
Object.assign(process.env, { DATABASE_URL: `file:${path.join(dir, "t.db")}`, SMTP_URL: "smtp://x", PUBLIC_SITE_URL: SITE, PASSKEYS: "on" });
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
let salt = 0;
vi.mock("@/lib/auth/password", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/password")>()),
  hashPassword: async (p: string) => `${p}$${++salt}`,
  verifyPassword: async (p: string, h: string) => h.split("$")[0] === p,
  verifyAgainstDummy: async () => false,
}));
const mails: { subject: string; text: string }[] = [];
vi.mock("@/lib/server/mailer", async (orig) => ({ ...(await orig<typeof import("@/lib/server/mailer")>()), sendMail: async (m: (typeof mails)[number]) => void mails.push(m) }));

const register = await import("../register/route");
const login = await import("../login/route");
const password = await import("../password/route");
const reset = await import("../reset/route");
const askCode = await import("../code/route");
const checkCode = await import("../code/check/route");
const keep = await import("../code/keep/route");
const signIn = await import("./in/route");
const own = await import("./own/route");
const fresh = await import("./new/route");
const offered = await import("./offered/route");
const account = await import("../../account/route");
const others = await import("../logout/others/route");
const ways = await import("../ways/route");
const attempt = await import("./try/route");
const { createResetToken } = await import("@/lib/auth/reset");
const { createSession, getSessionUser } = await import("@/lib/auth/session");
const { joinAccount, stillOpens, waysIn } = await import("@/lib/auth/identities");
const { deviceName, passkeyConfig, PASSKEYS_PER_ACCOUNT } = await import("@/lib/auth/passkeys");
const { getDb } = await import("@/lib/db/client");
const { passkeyChallenges, passkeys, sentMails, sessions, users } = await import("@/lib/db/schema");

/* ── A device: makes a key, signs with it, counts ── */

const head = (major: number, n: number) => (n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]));
/** As much of CBOR as a key and its wrapping need. */
function cbor(v: number | string | Buffer | Map<number | string, unknown>): Buffer {
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") return Buffer.concat([head(3, v.length), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x as number)])]);
}
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest();
interface Options {
  challenge: string;
  rpId?: string;
  rp?: { id: string };
  user?: { id: string };
  excludeCredentials?: { id: string }[];
}
/** What a test changes about an answer. */
interface Twist {
  origin?: string;
  rpId?: string;
  challenge?: string;
  verified?: boolean;
  counter?: number;
  user?: string;
}
class Device {
  id = randomBytes(32);
  key!: KeyObject;
  user = "";
  counter = 0;
  constructor(readonly counts = false) {}
  private client = (type: string, o: Options, tw: Twist) => Buffer.from(JSON.stringify({ type, challenge: tw.challenge ?? o.challenge, origin: tw.origin ?? SITE, crossOrigin: false }));
  private data(rpId: string, flags: number, tw: Twist, more = Buffer.alloc(0)) {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(tw.counter ?? (this.counts ? ++this.counter : 0));
    return Buffer.concat([sha(tw.rpId ?? rpId), Buffer.from([flags | 1 | (tw.verified === false ? 0 : 4)]), count, more]);
  }
  make(o: Options, tw: Twist = {}) {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.key = privateKey;
    this.user = o.user!.id;
    const { x, y } = publicKey.export({ format: "jwk" });
    const cose = cbor(new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x!, "base64url")], [-3, Buffer.from(y!, "base64url")]]));
    const authData = this.data(o.rp!.id, 0x40, tw, Buffer.concat([Buffer.alloc(16), Buffer.from([0, 32]), this.id, cose]));
    const attestation = cbor(new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
    return this.wrap({ clientDataJSON: this.client("webauthn.create", o, tw).toString("base64url"), attestationObject: attestation.toString("base64url"), transports: ["internal"] });
  }
  sign(o: Options, tw: Twist = {}) {
    const client = this.client("webauthn.get", o, tw);
    const authData = this.data(o.rpId!, 0, tw);
    const signature = sign("sha256", Buffer.concat([authData, sha(client)]), this.key);
    return this.wrap({ clientDataJSON: client.toString("base64url"), authenticatorData: authData.toString("base64url"), signature: signature.toString("base64url"), userHandle: tw.user ?? this.user });
  }
  private wrap = (response: object) => ({ id: this.id.toString("base64url"), rawId: this.id.toString("base64url"), type: "public-key", clientExtensionResults: {}, response });
}

let visitor = 0;
type Handler = (req: Request) => Promise<Response>;
interface Said {
  status: number;
  options?: Options;
  error?: string;
  field?: string;
  again?: boolean;
  offer?: boolean;
  waits?: unknown;
  left?: string;
  unknown?: object;
}
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
function visit() {
  const jar: Jar = new Map();
  const ip = `203.1.${++visitor >> 8}.${visitor & 255}`;
  const as = <T,>(f: () => T) => browser.now.run(jar, f);
  const send = (to: Handler, body: object = {}, origin = SITE): Promise<Said> =>
    as(async () => {
      const res = await to(new Request(`${SITE}/api`, { method: "POST", headers: { host: new URL(SITE).host, origin, "user-agent": PHONE, "x-forwarded-for": ip, "content-type": "application/json" }, body: JSON.stringify(body) }));
      return { status: res.status, ...((await res.json()) as object) };
    });
  return {
    jar,
    as,
    send,
    who: () => as(async () => (await getSessionUser())?.username ?? null),
    /** Signs in with a device: what it's asked, and its answer. */
    async open(d: Device, tw: Twist = {}, more: object = {}) {
      const { options } = await send(signIn.POST);
      return send(signIn.POST, { response: d.sign(options!, tw), ...more });
    },
    async add(d: Device, pw?: string, tw: Twist = {}, more: object = {}) {
      const asked = await send(own.POST, { password: pw });
      return asked.options ? send(own.POST, { response: d.make(asked.options, tw), ...more }) : asked;
    },
    async create(d: Device, name: string, tw: Twist = {}) {
      const asked = await send(fresh.POST, { username: name, email: `${name}@example.com` });
      return asked.options ? send(fresh.POST, { username: name, email: `${name}@example.com`, response: d.make(asked.options, tw) }) : asked;
    },
  };
}
const PW = "their password";
let n = 0;
let name = "";
let owner: ReturnType<typeof visit>;
const idOf = async (username: string) => (await (await getDb()).select({ id: users.id }).from(users).where(eq(users.username, username)))[0]!.id;
const keysOf = async (username: string) => (await getDb()).select().from(passkeys).where(eq(passkeys.userId, await idOf(username)));
const later = async (username: string) => (await getDb()).update(sessions).set({ createdAt: Date.now() - 11 * 60_000 }).where(eq(sessions.userId, await idOf(username)));

beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mails.length = 0;
  // The day's share is counted over all of them.
  await (await getDb()).delete(sentMails);
  name = `lee${++n}`;
  owner = visit();
  expect((await owner.send(register.POST, { username: name, email: `${name}@example.com`, password: PW })).status).toBe(201);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("where it works", () => {
  it.each([
    [SITE, { origin: SITE, rpID: "stormcentralwx.com" }],
    ["https://storm.example.org/", { origin: "https://storm.example.org", rpID: "storm.example.org" }],
    ["http://localhost:3000", { origin: "http://localhost:3000", rpID: "localhost" }],
    ["http://storm.example.org", null],
    ["https://203.0.113.7", null],
    ["https://[2001:db8::1]", null],
    ["", null],
  ])("%s", async (site, config) => {
    vi.stubEnv("PUBLIC_SITE_URL", site);
    expect(passkeyConfig()).toEqual(config);
    if (!config) expect((await visit().send(signIn.POST)).status).toBe(404);
  });

  it("isn't there at all unless the server says so, and for trying only in browsers that asked for it", async () => {
    const d = new Device();
    await owner.add(d, PW);
    const routes = [signIn.POST, own.POST, fresh.POST, offered.POST];
    const seen = async (v: ReturnType<typeof visit>) => v.as(async () => ((await (await ways.GET()).json()) as { passkeys: string | null }).passkeys);
    const listed = async () => owner.as(async () => ((await (await account.GET()).json()) as { ways: { passkeys: unknown[] } }).ways.passkeys.length);
    const go = (v: ReturnType<typeof visit>, how = "") => v.as(() => attempt.GET(new Request(`${SITE}/api/auth/passkey/try${how}`)));
    for (const mode of ["", "off", "yes"]) {
      vi.stubEnv("PASSKEYS", mode);
      for (const h of routes) expect((await owner.send(h, { password: PW })).status).toBe(404);
      expect([await seen(owner), await listed(), (await go(owner)).status, owner.jar.has("sc_try")]).toEqual([null, 1, 404, false]);
    }
    vi.stubEnv("PASSKEYS", "try");
    const v = visit();
    expect([await seen(v), (await v.send(signIn.POST)).status, await listed()]).toEqual([null, 404, 1]);
    const res = await go(v);
    expect([res.status, res.headers.get("location")]).toEqual([303, "/login"]);
    expect(await seen(v)).toBe(SITE);
    expect((await v.open(d)).status).toBe(200);
    await go(v, "?off");
    expect([await seen(v), (await v.send(signIn.POST)).status]).toEqual([null, 404]);
    vi.stubEnv("PASSKEYS", "on");
    expect([await seen(visit()), await listed()]).toEqual([SITE, 1]);
  });

  it("says which device it was", () => {
    expect(deviceName(PHONE)).toBe("Safari, iPhone");
    expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0")).toBe("Edge, Windows");
    expect(deviceName("Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36")).toBe("Samsung Internet, Android");
    expect(deviceName(null)).toBe("Device");
  });
});

describe("signing in with a device", () => {
  it("lets in who has it, on any browser it's used in, and says when it was", async () => {
    const d = new Device();
    expect((await owner.add(d, PW)).status).toBe(200);
    const there = visit();
    expect((await there.open(d)).status).toBe(200);
    expect(await there.who()).toBe(name);
    const [key] = await keysOf(name);
    expect(key).toMatchObject({ name: "Safari, iPhone", transports: '["internal"]' });
    expect(key!.usedAt).toBeGreaterThanOrEqual(key!.createdAt);
    await vi.waitFor(() => expect(mails.map((m) => m.subject)).toEqual(["A device was added to your Storm Central account"]));
    // In the language of the page. (An address that isn't confirmed gets one of a kind in a day.)
    await (await getDb()).delete(sentMails);
    expect((await owner.add(new Device(), PW, {}, { lang: "es" })).status).toBe(200);
    await vi.waitFor(() => expect(mails.at(-1)!.subject).toBe("Se agregó un dispositivo a tu cuenta de Storm Central"));
  });

  it.each([
    ["another site's page", { origin: "https://app.stormcentralwx.com.evil.test" }],
    ["our own other address", { origin: "https://stormcentralwx.com" }],
    ["a key for another name", { rpId: "evil.test" }],
    ["a device that didn't ask for a face, finger or PIN", { verified: false }],
    ["another account's number", { user: Buffer.from("somebody").toString("base64url") }],
  ] as [string, Twist][])("refuses %s", async (_, tw) => {
    const d = new Device();
    await owner.add(d, PW);
    const v = visit();
    expect((await v.open(d, tw)).status).toBe(401);
    expect(await v.who()).toBeNull();
    // Nor is a key made that way.
    if (!tw.user) expect((await owner.add(new Device(), PW, tw)).status).toBe(410);
  });

  it("refuses another key's signature", async () => {
    const [d, theirs] = [new Device(), new Device()];
    await owner.add(d, PW);
    theirs.key = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    theirs.id = d.id;
    theirs.user = d.user;
    expect((await visit().open(theirs)).status).toBe(401);
  });

  it("takes an answer once, within a minute, to what it asked and for that alone", async () => {
    const d = new Device();
    await owner.add(d, PW);
    const v = visit();
    const { options } = await v.send(signIn.POST);
    const response = d.sign(options!);
    const twice = await Promise.all([v.send(signIn.POST, { response }), visit().send(signIn.POST, { response })]);
    expect(twice.map((t) => t.status).sort()).toEqual([200, 410]);
    expect((await visit().send(signIn.POST, { response })).status).toBe(410);
    expect((await visit().open(d, { challenge: randomBytes(32).toString("base64url") })).status).toBe(410);
    const slow = await v.send(signIn.POST);
    vi.useFakeTimers({ now: Date.now() + 71_000, toFake: ["Date"] });
    expect((await v.send(signIn.POST, { response: d.sign(slow.options!) })).status).toBe(410);
    vi.useRealTimers();
    // What was asked for signing in makes no key.
    const asked = await owner.send(signIn.POST);
    expect((await owner.send(own.POST, { response: new Device().make({ ...asked.options!, rp: { id: "stormcentralwx.com" }, user: { id: d.user } }) })).status).toBe(410);
    // Those nobody answered go with the next one asked for, once they have run out.
    vi.useFakeTimers({ now: Date.now() + 200_000, toFake: ["Date"] });
    await v.send(signIn.POST);
    expect(await (await getDb()).select().from(passkeyChallenges)).toHaveLength(1);
  });

  it("notices a copy by its count, also at the same moment", async () => {
    const d = new Device(true);
    await owner.add(d, PW);
    expect((await visit().open(d)).status).toBe(200);
    expect((await visit().open(d, { counter: 1 })).status).toBe(401);
    const [a, b] = [visit(), visit()];
    const [oa, ob] = [await a.send(signIn.POST), await b.send(signIn.POST)];
    const got = await Promise.all([a.send(signIn.POST, { response: d.sign(oa.options!, { counter: 50 }) }), b.send(signIn.POST, { response: d.sign(ob.options!, { counter: 51 }) })]);
    expect(got.some((g) => g.status === 200)).toBe(true);
    expect((await visit().open(d, { counter: 50 })).status).toBe(401);
  });

  it("tells the browser to forget a key that opens nothing any more, and refuses other sites and rubbish", async () => {
    const d = new Device();
    await owner.add(d, PW);
    await (await getDb()).delete(passkeys).where(eq(passkeys.id, d.id.toString("base64url")));
    expect(await visit().open(d)).toMatchObject({ status: 404, unknown: { rpId: "stormcentralwx.com", credentialId: d.id.toString("base64url") } });
    for (const h of [signIn.POST, own.POST, own.DELETE, fresh.POST, offered.POST]) expect((await owner.send(h, {}, "https://evil.test")).status).toBe(403);
    for (const response of ["x", { id: "x" }, []]) expect((await visit().send(signIn.POST, { response })).status).toBeGreaterThanOrEqual(400);
  });
});

describe("a device and an account in Settings", () => {
  it("is added with the password, or right after signing in", async () => {
    expect((await owner.add(new Device(), "a wrong one")).status).toBe(400);
    expect((await owner.add(new Device())).status).toBe(200);
    await later(name);
    expect((await owner.add(new Device())).status).toBe(400);
    expect((await owner.add(new Device(), PW)).status).toBe(200);
    expect((await visit().add(new Device(), PW)).status).toBe(401);
    expect(await keysOf(name)).toHaveLength(2);
  });

  it("isn't added to somebody else's account, nor once the owner has reset it", async () => {
    const other = visit();
    await other.send(register.POST, { username: `${name}_b`, email: `${name}-b@example.com`, password: PW });
    const asked = await owner.send(own.POST, { password: PW });
    expect((await other.send(own.POST, { response: new Device().make(asked.options!) })).status).toBe(410);
    const again = await owner.send(own.POST, { password: PW });
    await visit().send(reset.POST, { token: await createResetToken(await idOf(name)), password: "the owner's own" });
    expect((await owner.send(own.POST, { response: new Device().make(again.options!) })).status).toBe(401);
    expect(await keysOf(name)).toEqual([]);
  });

  it("knows the devices it has, and has room for ten", async () => {
    const d = new Device();
    await owner.add(d, PW);
    expect((await owner.send(own.POST, { password: PW })).options!.excludeCredentials!.map((c) => c.id)).toEqual([d.id.toString("base64url")]);
    const id = await idOf(name);
    for (let i = 1; i < PASSKEYS_PER_ACCOUNT; i++) await (await getDb()).insert(passkeys).values({ id: `${name}-${i}`, userId: id, publicKey: Buffer.from([1]), counter: 0, transports: "[]", name: "x", createdAt: 1, usedAt: 1 });
    expect((await owner.send(own.POST, { password: PW })).status).toBe(409);
  });

  it("is taken away with the password, but not as the last way in", async () => {
    const [a, b] = [new Device(), new Device()];
    await owner.add(a, PW);
    const id = (d: Device) => d.id.toString("base64url");
    expect((await owner.send(own.DELETE, { id: id(a) })).status).toBe(400);
    expect((await owner.send(own.DELETE, { id: id(a), password: PW })).status).toBe(200);
    expect((await visit().open(a)).status).toBe(404);
    await vi.waitFor(() => expect(mails.at(-1)!.text).toMatch(/One device can no longer .* The device: Safari, iPhone, on .* UTC\./));

    const v = visit();
    const alone = `${name}_c`;
    expect((await v.create(a, alone)).status).toBe(201);
    expect((await v.send(own.DELETE, { id: id(a) })).status).toBe(409);
    expect((await v.add(b)).status).toBe(200);
    const both = await Promise.all([v.send(own.DELETE, { id: id(a) }), v.send(own.DELETE, { id: id(b) })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await keysOf(alone)).toHaveLength(1);
  });

  it("ends the sessions elsewhere when it's removed", async () => {
    const d = new Device();
    await owner.add(d, PW);
    const elsewhere = visit();
    await elsewhere.open(d);
    expect((await owner.send(own.DELETE, { id: d.id.toString("base64url"), password: PW })).status).toBe(200);
    expect([await elsewhere.who(), await owner.who()]).toEqual([null, name]);
  });

  it("is named in the mail about a changed password, which leaves it, while a reset ends it", async () => {
    const d = new Device();
    await owner.add(d, PW);
    expect((await owner.send(password.POST, { current: PW, password: "a different one" })).status).toBe(200);
    await vi.waitFor(() => expect(mails.at(-1)!.text).toContain("These can still sign in to it: Safari, iPhone."));
    expect((await visit().open(d)).status).toBe(200);
    expect(await visit().send(reset.POST, { token: await createResetToken(await idOf(name)), password: "the owner's own" })).toMatchObject({ status: 200, left: "all" });
    expect((await visit().open(d)).status).toBe(404);
  });

  it.each(["off", "try", "on"])("can always be seen and removed by its owner (%s)", async (mode) => {
    const d = new Device();
    await owner.add(d, PW);
    vi.stubEnv("PASSKEYS", mode);
    const id = d.id.toString("base64url");
    const shown = () => owner.as(async () => ((await (await account.GET()).json()) as { ways: { passkeys: { id: string }[] } }).ways.passkeys.map((k) => k.id));
    expect(await shown()).toEqual([id]);
    expect((await owner.send(own.DELETE, { id })).status).toBe(400);
    expect((await owner.send(own.DELETE, { id, password: PW })).status).toBe(200);
    expect(await shown()).toEqual([]);
  });

  it("goes with a change of password where that's asked for, and only then", async () => {
    const d = new Device();
    await owner.add(d, PW);
    const id = await idOf(name);
    expect(await joinAccount("google", { subject: `a-${name}`, email: "x@example.com" }, id, isNotNull(users.id))).toBe(true);
    expect((await owner.send(password.POST, { current: PW, password: "the second one" })).status).toBe(200);
    expect((await visit().open(d)).status).toBe(200);
    expect((await owner.send(password.POST, { current: "a wrong one", password: "the third one", alone: true })).status).toBe(400);
    expect((await visit().open(d)).status).toBe(200);
    expect((await owner.send(password.POST, { current: "the second one", password: "the third one", alone: true })).status).toBe(200);
    expect((await visit().open(d)).status).toBe(404);
    await vi.waitFor(() => expect(mails.at(-1)!.text).toContain("the other ways to sign in (Google, devices) were removed"));
    expect(await waysIn(id)).toMatchObject({ password: true, google: null, passkeys: [] });
    expect(await owner.who()).toBe(name);
  });

  it("is offered once, whatever the answer, and never to who has one", async () => {
    expect((await visit().send(offered.POST)).status).toBe(401);
    expect([(await owner.send(offered.POST)).offer, (await owner.send(offered.POST)).offer]).toEqual([true, false]);
    const v = visit();
    await v.create(new Device(), `${name}_d`);
    expect((await v.send(offered.POST)).offer).toBe(false);
  });

  it("goes with its account", async () => {
    const d = new Device();
    await owner.add(d, PW);
    expect((await owner.send(account.DELETE, { password: PW })).status).toBe(200);
    expect((await visit().open(d)).status).toBe(404);
  });
});

describe("signing out everywhere else", () => {
  it("leaves this browser in and other accounts alone, and takes the password", async () => {
    const [phone, another] = [visit(), visit()];
    await phone.send(login.POST, { identifier: name, password: PW });
    await another.send(register.POST, { username: `${name}_s`, email: `${name}-s@example.com`, password: PW });
    for (const pw of [undefined, "a wrong one"]) expect((await owner.send(others.POST, { password: pw })).status).toBe(400);
    expect((await visit().send(others.POST, { password: PW })).status).toBe(401);
    expect((await owner.send(others.POST, { password: PW }, "https://evil.test")).status).toBe(403);
    expect(await phone.who()).toBe(name);
    expect((await owner.send(others.POST, { password: PW })).status).toBe(200);
    expect([await owner.who(), await phone.who(), await another.who()]).toEqual([name, null, `${name}_s`]);
  });

  it("asks who has no password to have signed in just now", async () => {
    const d = new Device();
    const v = visit();
    const alone = `${name}_e`;
    await v.create(d, alone);
    await later(alone);
    expect(await v.send(others.POST)).toMatchObject({ status: 400, again: true });
    await v.open(d, {}, { again: true });
    expect((await v.send(others.POST)).status).toBe(200);
  });
});

describe("an account made with a device alone", () => {
  it("is opened by it, by no password, and shows by it that it's still them", async () => {
    const d = new Device();
    const v = visit();
    const alone = `${name}_x`;
    expect((await v.create(d, alone)).status).toBe(201);
    expect(await v.who()).toBe(alone);
    for (const pw of ["", " ", "x"]) expect((await visit().send(login.POST, { identifier: alone, password: pw })).status).toBeGreaterThanOrEqual(400);
    await later(alone);
    expect(await v.send(password.POST, { password: "their first one" })).toMatchObject({ status: 400, again: true });
    const theirs = new Device();
    await owner.add(theirs, PW);
    expect((await v.open(theirs, {}, { again: true })).status).toBe(409);
    expect((await v.open(d, {}, { again: true })).status).toBe(200);
    expect((await v.send(password.POST, { password: "their first one" })).status).toBe(200);
  });

  it("has the same rules for its name and address, before and after the device was asked", async () => {
    const v = visit();
    expect(await v.send(fresh.POST, { username: name, email: "free@example.com" })).toMatchObject({ status: 409, field: "username" });
    expect(await v.send(fresh.POST, { username: "free_name", email: `${name}@example.com` })).toMatchObject({ status: 409, field: "email" });
    expect(await v.send(fresh.POST, { username: "a b", email: "free@example.com" })).toMatchObject({ status: 400, field: "username" });
    expect(await v.send(fresh.POST, { username: "StormCentral_Official", email: "free@example.com" })).toMatchObject({ status: 409, field: "username" });
    const { options } = await v.send(fresh.POST, { username: `${name}_y`, email: `${name}-y@example.com` });
    const response = new Device().make(options!);
    expect((await v.send(fresh.POST, { username: name, email: `${name}-y@example.com`, response })).status).toBe(409);
    expect(await v.who()).toBeNull();
  });

  it("waits, with everybody out, until who has the mailbox says whether they made it", async () => {
    const d = new Device();
    const maker = visit();
    const alone = `${name}_z`;
    await maker.create(d, alone);
    const box = visit();
    await box.send(askCode.POST, { identifier: alone });
    const code = await vi.waitFor(() => /code is (\d{6})/.exec(mails.at(-1)?.text ?? "")![1]!);
    expect((await box.send(checkCode.POST, { code })).waits).toBe(true);
    expect([await maker.who(), (await visit().open(d)).status, (await box.add(new Device())).status]).toEqual([null, 403, 409]);
    expect(await browser.now.run(box.jar, async () => (await (await keep.GET()).json()) as unknown)).toEqual({ waits: { password: false, passkeys: ["Safari, iPhone"], google: null } });
  });

  it("waits too when it has a Google account with another address", async () => {
    const d = new Device();
    const maker = visit();
    const alone = `${name}_g`;
    await maker.create(d, alone);
    const id = await idOf(alone);
    const theirs = `g-${alone}`;
    expect(await joinAccount("google", { subject: theirs, email: "maker@example.com" }, id, isNotNull(users.id))).toBe(true);
    expect((await maker.send(own.DELETE, { id: d.id.toString("base64url") })).status).toBe(200);
    const box = visit();
    await box.send(askCode.POST, { identifier: alone });
    const code = await vi.waitFor(() => /code is (\d{6})/.exec(mails.at(-1)?.text ?? "")![1]!);
    expect((await box.send(checkCode.POST, { code })).waits).toBe(true);
    const comes = () => browser.now.run(new Map(), () => createSession(id, stillOpens("google", theirs)));
    expect(await comes()).toBe(false);
    // The question comes before a change in Settings.
    expect((await box.send(password.POST, { password: "the mailbox's own" })).status).toBe(409);
    await box.send(keep.POST, { password: "the mailbox's own" });
    expect(await comes()).toBe(false);
  });

  it.each([true, false])("then opens or not, as they say (kept: %s)", async (kept) => {
    const d = new Device();
    const alone = `${name}_k`;
    await visit().create(d, alone);
    const box = visit();
    await box.send(askCode.POST, { identifier: alone });
    const code = await vi.waitFor(() => /code is (\d{6})/.exec(mails.at(-1)?.text ?? "")![1]!);
    await box.send(checkCode.POST, { code });
    expect((await box.send(keep.POST, kept ? { keep: true } : { password: "the mailbox's own" })).status).toBe(200);
    expect((await visit().open(d)).status).toBe(kept ? 200 : 404);
    expect(await box.who()).toBe(alone);
  });
});
