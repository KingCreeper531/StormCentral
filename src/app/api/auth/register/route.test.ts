import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

// A throwaway database for the real route (getDb reads DATABASE_URL once).
const dir = mkdtempSync(path.join(tmpdir(), "sc-register-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;
const sessions = vi.hoisted(() => ({ made: 0, hashes: [] as (string | undefined)[] }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), createSession: async (_: string, hash?: string) => (sessions.hashes.push(hash), sessions.made++, true), getSessionUser: async () => null }));
vi.mock("@/lib/auth/password", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/password")>()), hashPassword: async (p: string) => `h of ${p}`, verifyPassword: async (p: string, h: string) => h === `h of ${p}` }));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const { POST } = await import("./route");

const register = (ip: string, username: string, more: Record<string, string> = {}) =>
  POST(
    new Request("https://storm.test/api/auth/register", {
      method: "POST",
      headers: { host: "storm.test", origin: "https://storm.test", "x-forwarded-for": ip, "content-type": "application/json" },
      body: JSON.stringify({ username, email: `${username}@example.com`, password: "long enough pw", ...more }),
    }),
  );

describe("/api/auth/register", () => {
  it("doesn't count mistakes as accounts", async () => {
    const mistakes = [register("203.0.113.1", "ab"), register("203.0.113.1", "norman", { email: "nope" }), register("203.0.113.1", "norman", { password: "short" })];
    for (const res of await Promise.all([...mistakes, ...mistakes.map(() => register("203.0.113.1", "a b"))])) expect(res.status).toBe(400);
    expect((await register("203.0.113.1", "norman")).status).toBe(201);
    for (let i = 0; i < 6; i++) expect((await register("203.0.113.1", "norman", { password: "somebody else's" })).status).toBe(409);
    expect((await register("203.0.113.1", "tulsa")).status).toBe(201);
  });

  it("says which field is wrong, the page's first one first", async () => {
    const said = async (username: string, more: Record<string, string> = {}) => (await register("203.0.113.9", username, more)).json();
    expect(await said("", { email: "nope", password: "" })).toEqual({ error: "Enter a valid email", field: "email" });
    expect(await said("a", { password: "" })).toMatchObject({ field: "username" });
    expect(await said("someone", { password: "short" })).toEqual({ error: "Use at least 10 characters", field: "password" });
    expect(await said("StormCentral_Official")).toMatchObject({ field: "username" });
    await register("203.0.113.9", "someone");
    expect(await said("Someone", { email: "new@example.com" })).toMatchObject({ field: "username" });
    expect(await said("somebody", { email: "someone@example.com" })).toMatchObject({ field: "email" });
  });

  it("signs in who sends the very same once more after the line broke, for some minutes, and nobody else", async () => {
    expect((await register("203.0.113.10", "again")).status).toBe(201);
    const { made } = sessions;
    expect([(await register("203.0.113.10", "Again")).status, sessions.made]).toEqual([201, made + 1]);
    // Only while that password still is the account's: createSession asks for it when it writes.
    expect(sessions.hashes.at(-1)).toBe("h of long enough pw");
    for (const other of [{ password: "another long pw" }, { email: "other@example.com" }] as Record<string, string>[]) expect((await register("203.0.113.10", "again", other)).status).toBe(409);
    // Guesses are counted with those at signing in, and one that's right then doesn't help any more.
    for (let i = 0; i < 8; i++) await register("203.0.113.11", "again", { password: `guess number ${i}` });
    expect((await register("203.0.113.11", "again")).status).toBe(409);
    expect((await register("203.0.113.10", "older")).status).toBe(201);
    const { getDb } = await import("@/lib/db/client");
    const { users } = await import("@/lib/db/schema");
    await (await getDb()).update(users).set({ createdAt: Date.now() - 11 * 60_000 });
    expect((await register("203.0.113.10", "older")).status).toBe(409);
    expect(sessions.made).toBe(made + 2);
  });

  it("signs in both of two that came at the same moment", async () => {
    const both = await Promise.all([register("203.0.113.12", "twice"), register("203.0.113.12", "twice")]);
    expect(both.map((r) => r.status)).toEqual([201, 201]);
    const { getDb } = await import("@/lib/db/client");
    const { users } = await import("@/lib/db/schema");
    expect((await (await getDb()).select().from(users)).filter((u) => u.username === "twice")).toHaveLength(1);
  });

  it("makes ten accounts an hour from one address, then says how long to wait", async () => {
    for (let i = 0; i < 10; i++) expect((await register("203.0.113.2", `many${i}`)).status).toBe(201);
    const res = await register("203.0.113.2", "many10");
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "Too many tries from this connection. Try again in 60 min." });
    expect((await register("203.0.113.3", "many10")).status).toBe(201);
  });

  it("still stops someone trying out which names are taken", async () => {
    let last = 0;
    for (let i = 0; i < 101; i++) last = (await register("203.0.113.4", "norman")).status;
    expect(last).toBe(429);
  });
});
