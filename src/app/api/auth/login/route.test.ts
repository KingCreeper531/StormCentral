import { beforeEach, describe, expect, it, vi } from "vitest";

const limits = vi.hoisted(() => ({ keys: [] as string[] }));
vi.mock("@/lib/server/rate-limit", async (orig) => {
  const real = await orig<typeof import("@/lib/server/rate-limit")>();
  return { ...real, rateLimit: (key: string, ...rest: [number, number]) => (limits.keys.push(key), real.rateLimit(key, ...rest)) };
});
const account = vi.hoisted(() => ({ rows: [] as object[], check: async () => false }));
vi.mock("@/lib/db/client", () => ({ getDb: async () => ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => account.rows }) }) }) }) }));
vi.mock("@/lib/auth/password", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/password")>()), verifyAgainstDummy: async () => false, verifyPassword: () => account.check() }));
vi.mock("@/lib/auth/session", () => ({ createSession: async () => true, getSessionUser: async () => null }));

const { POST } = await import("./route");
const { PasswordsBusy } = await import("@/lib/auth/password");

const login = (ip: string, body: BodyInit, headers: Record<string, string> = {}) =>
  POST(
    new Request("https://storm.test/api/auth/login", {
      method: "POST",
      headers: { host: "storm.test", origin: "https://storm.test", "x-forwarded-for": ip, "content-type": "application/json", ...headers },
      body,
      duplex: "half",
    } as RequestInit),
  );

beforeEach(() => {
  limits.keys = [];
  account.rows = [];
  account.check = async () => false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("/api/auth/login", () => {
  it("refuses a throttled IP before reading the body, without touching the account counters", async () => {
    for (let i = 0; i < 40; i++) expect((await login("203.0.113.9", JSON.stringify({ identifier: `user${i}`, password: "pw" }))).status).toBe(401);
    expect(limits.keys.filter((k) => k.startsWith("login-acct:"))).toHaveLength(40);

    limits.keys = [];
    let pulled = 0;
    const body = new ReadableStream({ pull: (c) => (pulled++, c.close()) }, { highWaterMark: 0 });
    const res = await login("203.0.113.9", body);
    expect(res.status).toBe(429);
    expect(pulled).toBe(0);
    for (let i = 0; i < 50; i++) await login("203.0.113.9", JSON.stringify({ identifier: `flood${i}`, password: "pw" }));
    expect(limits.keys.every((k) => k.startsWith("login-ip:"))).toBe(true);
  });

  it("refuses an oversized body", async () => {
    expect((await login("203.0.113.10", "{}", { "content-length": String(1024 * 1024) })).status).toBe(413);
    expect((await login("203.0.113.10", JSON.stringify({ identifier: "bob", password: "x".repeat(40_000) }))).status).toBe(413);
    expect((await login("203.0.113.10", "{not json")).status).toBe(400);
  });

  it("lets a whole school sign in from one address", async () => {
    account.rows = [{ id: "1", username: "a", displayName: "A", passwordHash: "h", pausedAt: null }];
    account.check = async () => true;
    for (let i = 0; i < 200; i++) {
      account.rows = [{ id: `pupil${i}`, username: "a", displayName: "A", passwordHash: "h", pausedAt: null }];
      expect((await login("203.0.113.11", JSON.stringify({ identifier: `pupil${i}`, password: "pw" }))).status).toBe(200);
    }
  });

  it("counts only wrong passwords for an account", async () => {
    account.rows = [{ id: "5", username: "a", displayName: "A", passwordHash: "h", pausedAt: null }];
    account.check = async () => true;
    const tries = async (n: number, ip: string) => {
      let last = 0;
      for (let i = 0; i < n; i++) last = (await login(ip, JSON.stringify({ identifier: "often", password: "pw" }))).status;
      return last;
    };
    expect(await tries(20, "203.0.113.13")).toBe(200);
    account.check = async () => false;
    expect(await tries(8, "203.0.113.14")).toBe(401);
    expect(await tries(1, "203.0.113.15")).toBe(429);
  });

  it("lets one account sign in often, but not without end", async () => {
    account.rows = [{ id: "7", username: "a", displayName: "A", passwordHash: "h", pausedAt: null }];
    account.check = async () => true;
    const got = [];
    for (let i = 0; i < 61; i++) got.push((await login("203.0.113.16", JSON.stringify({ identifier: "a", password: "pw" }))).status);
    expect([got.slice(0, 60).every((s) => s === 200), got[60]]).toEqual([true, 429]);
  });

  it("asks to try again shortly when too many passwords are being checked", async () => {
    account.rows = [{ id: "1", username: "a", displayName: "A", passwordHash: "h", pausedAt: null }];
    account.check = async () => {
      throw new PasswordsBusy();
    };
    const res = await login("203.0.113.12", JSON.stringify({ identifier: "a", password: "pw" }));
    expect([res.status, res.headers.get("Retry-After")]).toEqual([429, "5"]);
  });
});
