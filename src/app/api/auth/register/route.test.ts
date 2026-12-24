import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

// A throwaway database for the real route (getDb reads DATABASE_URL once).
const dir = mkdtempSync(path.join(tmpdir(), "sc-register-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), createSession: async () => {} }));
vi.mock("@/lib/auth/password", () => ({ hashPassword: async () => "h" }));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const { POST } = await import("./route");

const register = (ip: string, username: string, more: Record<string, string> = {}) =>
  POST(
    new Request("https://storm.test/api/auth/register", {
      method: "POST",
      headers: { host: "storm.test", origin: "https://storm.test", "x-forwarded-for": ip, "content-type": "application/json" },
      body: JSON.stringify({ username, email: `${username}@example.com`, password: "long enough pw", agree: "yes", ...more }),
    }),
  );

describe("/api/auth/register", () => {
  it("doesn't count mistakes as accounts", async () => {
    const mistakes = [register("203.0.113.1", "ab"), register("203.0.113.1", "norman", { email: "nope" }), register("203.0.113.1", "norman", { password: "short" })];
    for (const res of await Promise.all([...mistakes, ...mistakes.map(() => register("203.0.113.1", "a b"))])) expect(res.status).toBe(400);
    expect((await register("203.0.113.1", "norman")).status).toBe(201);
    for (let i = 0; i < 6; i++) expect((await register("203.0.113.1", "norman")).status).toBe(409);
    expect((await register("203.0.113.1", "tulsa")).status).toBe(201);
  });

  it("makes five accounts an hour from one address, then says how long to wait", async () => {
    for (let i = 0; i < 5; i++) expect((await register("203.0.113.2", `many${i}`)).status).toBe(201);
    const res = await register("203.0.113.2", "many5");
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "Too many tries from this connection. Try again in 60 min." });
    expect((await register("203.0.113.3", "many5")).status).toBe(201);
  });

  it("needs the box about the rules ticked", async () => {
    const res = await register("203.0.113.5", "unticked", { agree: "" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Tick the box to accept the community guidelines first" });
  });

  it("still stops someone trying out which names are taken", async () => {
    let last = 0;
    for (let i = 0; i < 41; i++) last = (await register("203.0.113.4", "norman")).status;
    expect(last).toBe(429);
  });
});
