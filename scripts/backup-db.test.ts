import { createClient } from "@libsql/client";
import { describe, expect, it, vi } from "vitest";
import { SCHEMA_SQL } from "../src/lib/db/schema";
import { again, decrypt, dumpSql, encrypt, literal, quoteIdent, readTables, type Table } from "./backup-db";

describe("database backup", () => {
  it("asks a database that doesn't answer three times", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const once = vi.fn().mockRejectedValueOnce(new Error("fetch failed")).mockResolvedValue("tables");
    expect(await again(once, [0, 0])).toBe("tables");
    const down = vi.fn().mockRejectedValue(new Error("fetch failed"));
    await expect(again(down, [0, 0])).rejects.toThrow("fetch failed");
    expect(down).toHaveBeenCalledTimes(3);
  });

  it("writes SQL literals safely", () => {
    expect(literal(null)).toBe("NULL");
    expect(literal(42)).toBe("42");
    expect(literal("it's")).toBe("'it''s'");
    expect(literal(new Uint8Array([0xde, 0xad]))).toBe("X'dead'");
    expect(quoteIdent('we"ird')).toBe('"we""ird"');
  });

  it("encrypts so only the passphrase opens it", () => {
    const sealed = encrypt(Buffer.from("SELECT 1;"), "correct horse");
    expect(sealed.includes(Buffer.from("SELECT"))).toBe(false);
    expect(decrypt(sealed, "correct horse").toString()).toBe("SELECT 1;");
    expect(() => decrypt(sealed, "wrong")).toThrow(/Wrong passphrase/);
    expect(() => decrypt(Buffer.from("nope"), "x")).toThrow(/Not a Storm Central backup/);
  });

  it("restores into an empty database exactly as it was", async () => {
    const src = createClient({ url: ":memory:" });
    await src.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, bio TEXT, avatar BLOB)");
    await src.execute("CREATE INDEX users_name ON users (name)");
    await src.execute({ sql: "INSERT INTO users VALUES (1, ?, ?, ?), (2, ?, NULL, NULL)", args: ["O'Brien", "storm 'chaser'\nline two", new Uint8Array([1, 2, 3]), "Kim"] });
    const res = await src.execute("SELECT * FROM users");
    const tables: Table[] = [{ name: "users", sql: "CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, bio TEXT, avatar BLOB)", columns: res.columns, rows: res.rows.map((r) => res.columns.map((c) => r[c] as never)) }];
    const sql = decrypt(encrypt(Buffer.from(dumpSql(tables, ["CREATE INDEX users_name ON users (name)"])), "p"), "p").toString();
    const dst = createClient({ url: ":memory:" });
    await dst.executeMultiple(sql);
    const back = await dst.execute("SELECT id, name, bio, hex(avatar) AS a FROM users ORDER BY id");
    expect(back.rows.map((r) => [r.id, r.name, r.bio, r.a])).toEqual([
      [1, "O'Brien", "storm 'chaser'\nline two", "010203"],
      [2, "Kim", null, ""],
    ]);
    expect((await dst.execute("SELECT name FROM sqlite_master WHERE type='index'")).rows.map((r) => r.name)).toContain("users_name");
  });

  it("has everything but the phones that get warnings, which are told that switching off deletes them", async () => {
    const src = createClient({ url: ":memory:" });
    await src.executeMultiple(SCHEMA_SQL);
    await src.execute("CREATE INDEX phones ON push_registrations (seen_day)");
    await src.execute("INSERT INTO push_registrations VALUES ('p1', 'https://fcm.googleapis.com/fcm/send/secret-address', 'p', 'a', '[\"135:-325\"]', 511, 1, 20810)");
    await src.execute("INSERT INTO users (id, username, email, password_hash, display_name, avatar_hue, created_at) VALUES ('u1', 'kim', 'k@example.com', 'h', 'Kim', 1, 1)");
    const { tables, indexes } = await readTables(src);
    const sql = dumpSql(tables, indexes);
    for (const word of ["push_registrations", "secret-address", "135:-325"]) expect(sql).not.toContain(word);
    const all = await src.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'push_registrations' AND name NOT LIKE 'sqlite_%'");
    expect(tables.map((t) => t.name).sort()).toEqual(all.rows.map((r) => r.name).sort());
    expect(tables.find((t) => t.name === "users")?.rows).toHaveLength(1);
    const dst = createClient({ url: ":memory:" });
    await dst.executeMultiple(sql);
  });
});
