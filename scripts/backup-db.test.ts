import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { describe, expect, it, vi } from "vitest";
import { SCHEMA_SQL } from "../src/lib/db/schema";
import { again, backup, decrypt, dumpSql, encrypt, literal, quoteIdent, readTables, tryRestore, withoutAddress, type Table } from "./backup-db";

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

  it("has everything but the phones that get warnings, which are told that switching off deletes them, and strangers' pictures", async () => {
    const src = createClient({ url: ":memory:" });
    await src.executeMultiple(SCHEMA_SQL);
    await src.execute("CREATE INDEX phones ON push_registrations (seen_day)");
    await src.execute("INSERT INTO push_registrations VALUES ('p1', 'https://fcm.googleapis.com/fcm/send/secret-address', 'p', 'a', '[\"135:-325\"]', 511, 1, 20810)");
    await src.execute("INSERT INTO pending_sign_ins VALUES ('x', 'google', '1', 'on-the-way@example.com', '/', 1)");
    await src.execute("INSERT INTO users (id, username, email, password_hash, display_name, avatar_hue, created_at) VALUES ('u1', 'kim', 'k@example.com', 'h', 'Kim', 1, 1)");
    const { tables, indexes } = await readTables(src);
    const sql = dumpSql(tables, indexes);
    for (const word of ["pending_sign_ins", "sign_in_codes", "passkey_challenges", "sent_mails", "issue_pictures", "on-the-way", "push_registrations", "secret-address", "135:-325"]) expect(sql).not.toContain(word);
    const all = await src.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('push_registrations', 'pending_sign_ins', 'sign_in_codes', 'passkey_challenges', 'sent_mails', 'issue_pictures') AND name NOT LIKE 'sqlite_%'");
    expect(tables.map((t) => t.name).sort()).toEqual(all.rows.map((r) => r.name).sort());
    expect(tables.find((t) => t.name === "users")?.rows).toHaveLength(1);
    const dst = createClient({ url: ":memory:" });
    await dst.executeMultiple(sql);
  });

  describe("is only a success once it was restored", () => {
    const filled = async () => {
      const src = createClient({ url: ":memory:" });
      await src.executeMultiple(SCHEMA_SQL);
      for (const id of ["u1", "u2"]) await src.execute({ sql: "INSERT INTO users (id, username, email, password_hash, display_name, avatar_hue, created_at) VALUES (?, ?, ?, 'h', 'O''Brien ñ', 1.5, 1)", args: [id, id, id] });
      return src;
    };
    const dir = mkdtempSync(path.join(tmpdir(), "backup-"));
    const env = { DATABASE_URL: "libsql://x", BACKUP_PASSPHRASE: "correct horse battery staple", BACKUP_OUT: path.join(dir, "b.enc"), GITHUB_STEP_SUMMARY: path.join(dir, "summary") };

    it("writes the file, tries it and says what was in it", async () => {
      const said = vi.spyOn(console, "log").mockImplementation(() => {});
      const src = await filled();
      await backup(env, () => src);
      expect(readFileSync(env.GITHUB_STEP_SUMMARY, "utf8")).toMatch(/^## Backed up\n\n\d+ tables\. Restored into an empty database, all of them came back the same\.\n$/);
      const { tables, indexes } = await readTables(src);
      // The log is public: no names of tables, and no number but how many there are.
      const log = said.mock.calls.flat().join("\n");
      expect(log.match(/\d+/g)).toEqual([String(tables.length)]);
      for (const t of tables) expect(log).not.toContain(t.name);
      expect(indexes.length).toBeGreaterThan(5);
      await tryRestore(readFileSync(env.BACKUP_OUT), env.BACKUP_PASSPHRASE, tables, indexes);
    });

    it("finds a row that is missing or another, a table and an index that are gone, and the wrong passphrase", async () => {
      const src = await filled();
      const whole = await readTables(src);
      const fails = async (change: (t: Table[], i: string[]) => string) => {
        const { tables, indexes } = await readTables(src);
        const sql = change(tables, indexes);
        return tryRestore(encrypt(Buffer.from(sql), "p"), "p", whole.tables, whole.indexes).then(() => "", (e: Error) => e.message);
      };
      expect(await fails((t, i) => dumpSql(t, i))).toBe("");
      expect(await fails((t, i) => (t.find((x) => x.name === "users")!.rows.pop(), dumpSql(t, i)))).toContain("came back with other rows");
      expect(await fails((t, i) => dumpSql(t, i).replace("O''Brien ñ", "O''Brien n"))).toMatch(/: 1 of \d+ tables came back with other rows/);
      expect(await fails((t, i) => dumpSql(t.filter((x) => x.name !== "blocks"), i.filter((x) => !/ON blocks/i.test(x))))).toMatch(/: 1 of \d+ tables/);
      expect(await fails((t, i) => dumpSql(t, i.slice(1)))).toContain("not the same tables and indexes");
      // The database's own words could quote somebody's row.
      const broken = await fails((t, i) => dumpSql(t, i).replace("'O''Brien ñ'", "'O'Brien ñ'"));
      expect(broken).toContain("can't be restored");
      expect(broken).not.toMatch(/Brien|users/);
      await expect(tryRestore(encrypt(Buffer.from("SELECT 1;"), "p"), "q", [], [])).rejects.toThrow("Wrong passphrase");
    });

    it("fails for a database with nothing in it, and leaves no file", async () => {
      rmSync(env.BACKUP_OUT, { force: true });
      const empty = createClient({ url: ":memory:" });
      await empty.executeMultiple(SCHEMA_SQL);
      await expect(backup(env, () => empty)).rejects.toThrow("no rows at all");
      expect(existsSync(env.BACKUP_OUT)).toBe(false);
      rmSync(dir, { recursive: true, force: true });
    });
  });

  it("keeps the database's address out of the public log, and takes no passphrase that can be guessed", async () => {
    const url = "libsql://storm-owner.turso.io";
    expect(withoutAddress(`getaddrinfo ENOTFOUND storm-owner.turso.io (${url})`, url)).toBe("getaddrinfo ENOTFOUND (the database's address) ((the database's address))");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    log.mockClear();
    await again(vi.fn().mockRejectedValueOnce(new Error("no storm-owner.turso.io")).mockResolvedValue(1), [0], (e) => withoutAddress(String(e), url));
    expect(log.mock.calls.flat().join()).not.toContain("storm-owner");
    await expect(backup({ DATABASE_URL: url, BACKUP_PASSPHRASE: "storm2026" })).rejects.toThrow("too short");
  });

  it("never looks like a success without its secrets", () => {
    const yml = readFileSync(path.resolve(import.meta.dirname, "../.github/workflows/backup.yml"), "utf8");
    const [, nothing, real] = yml.split(/^ {2}(?:nothing|backup):$/m);
    expect(nothing).toContain('name: "NOT BACKED UP: secrets missing"\n    needs: secrets\n    if: needs.secrets.outputs.there != \'true\'');
    expect(nothing).toContain("GITHUB_STEP_SUMMARY");
    expect(real).toContain("if: needs.secrets.outputs.there == 'true'");
    // Every step of the real one fails the run, and the health check knows its file by this name.
    expect(real).not.toMatch(/continue-on-error|\n {8}if:/);
    expect(real).toContain("name: database-backup\n");
    expect(readFileSync(path.resolve(import.meta.dirname, "../shorts/health.ts"), "utf8")).toContain("artifacts?name=database-backup&");
  });
});
