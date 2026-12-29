import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { afterEach, expect, it, vi } from "vitest";
import { openDb } from "./client";
import { users } from "./schema";

afterEach(() => void vi.restoreAllMocks());

it("gives up on a database that takes requests but never answers", async () => {
  const silent = createServer(() => {}).listen(0, "127.0.0.1");
  await new Promise((r) => silent.once("listening", r));
  const real = AbortSignal.timeout.bind(AbortSignal);
  const asked = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => real(ms / 100));
  await expect(openDb(`http://127.0.0.1:${(silent.address() as AddressInfo).port}`)).rejects.toThrow();
  expect(asked).toHaveBeenCalledWith(10_000);
  silent.closeAllConnections();
  silent.close();
});

it("knows which accounts were here before addresses were confirmed, and that new ones weren't", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sc-older-"));
  const url = `file:${path.join(dir, "t.db")}`;
  const old = createClient({ url });
  await old.execute("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, display_name TEXT NOT NULL, avatar_hue INTEGER NOT NULL, bio TEXT, created_at INTEGER NOT NULL)");
  await old.execute("INSERT INTO users VALUES ('u1', 'kim', 'kim@example.com', 'h', 'Kim', 1, NULL, 1)");
  old.close();
  for (let i = 0; i < 2; i++) {
    const { client, db } = await openDb(url);
    if (i === 0) await db.insert(users).values({ id: "u2", username: "lee", email: "lee@example.com", passwordHash: "h", displayName: "Lee", avatarHue: 1, createdAt: 2 });
    expect((await db.select({ id: users.id, older: users.older, at: users.emailConfirmedAt }).from(users)).sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "u1", older: 1, at: null },
      { id: "u2", older: 0, at: null },
    ]);
    client.close();
  }
  rmSync(dir, { recursive: true, force: true });
});
