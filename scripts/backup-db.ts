/**
 * Nightly backup of Storm Central's database (accounts, spotter reports,
 * synced settings, but not the phones that get warnings): .github/workflows/backup.yml runs it and keeps the file
 * as an artifact for 30 days.
 *
 *   node backup-db.mjs                     dump DATABASE_URL (+ DATABASE_AUTH_TOKEN) to BACKUP_OUT (default backup.sql.gz.enc)
 *   node backup-db.mjs decrypt FILE [OUT]  turn a backup back into plain SQL (default OUT: FILE without .gz.enc)
 *
 * It's only a success once the file was restored into an empty database and had the same rows in it.
 *
 * The dump is plain SQL (the schema, then INSERTs), gzipped and encrypted
 * with AES-256-GCM under a key derived (scrypt) from BACKUP_PASSPHRASE, so a
 * leaked artifact is useless without the passphrase. Restore: decrypt, then
 * `turso db shell <db> < backup.sql` (or sqlite3 for a local copy).
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { appendFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Client } from "@libsql/client";

const MAGIC = Buffer.from("SCBK2");

type Value = string | number | bigint | null | ArrayBuffer | Uint8Array | boolean;

/** A value as an SQL literal. */
export function literal(v: Value): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  if (v instanceof ArrayBuffer || v instanceof Uint8Array) return `X'${Buffer.from(v as Uint8Array).toString("hex")}'`;
  return `'${String(v).replace(/'/g, "''")}'`;
}

export const quoteIdent = (s: string) => `"${s.replace(/"/g, '""')}"`;

export interface Table {
  name: string;
  sql: string;
  columns: string[];
  rows: Value[][];
}

/** The dump: schema then data, in one transaction, foreign keys off while loading. */
export function dumpSql(tables: Table[], indexes: string[], at = new Date()): string {
  const out = [`-- Storm Central database backup, ${at.toISOString()}`, "PRAGMA foreign_keys=OFF;", "BEGIN TRANSACTION;"];
  for (const t of tables) {
    out.push(`${t.sql};`);
    const cols = t.columns.map(quoteIdent).join(", ");
    for (const r of t.rows) out.push(`INSERT INTO ${quoteIdent(t.name)} (${cols}) VALUES (${r.map(literal).join(", ")});`);
  }
  for (const i of indexes) out.push(`${i};`);
  out.push("COMMIT;", "");
  return out.join("\n");
}

/**
 * Whoever is signed in to GitHub can download the file, since the repository is public, and try passphrases on it at
 * home. Each try takes 128 MB and about half a second (scrypt with N = 2^17, what OWASP recommends); Node's own default
 * is an eighth of that. Only a long passphrase really holds, so a short one isn't taken.
 */
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 };
export const SHORTEST_PASSPHRASE = 20;
const keyFor = (pass: string, salt: Buffer) => scryptSync(pass, salt, 32, SCRYPT);

export function encrypt(plain: Buffer, pass: string): Buffer {
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFor(pass, salt), iv);
  const body = Buffer.concat([c.update(gzipSync(plain)), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}

export function decrypt(file: Buffer, pass: string): Buffer {
  if (!file.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Not a Storm Central backup.");
  let o = MAGIC.length;
  const salt = file.subarray(o, (o += 16)), iv = file.subarray(o, (o += 12)), tag = file.subarray(o, (o += 16));
  const d = createDecipheriv("aes-256-gcm", keyFor(pass, salt), iv);
  d.setAuthTag(tag);
  try {
    return gunzipSync(Buffer.concat([d.update(file.subarray(o)), d.final()]));
  } catch {
    throw new Error("Wrong passphrase, or the file is damaged.");
  }
}

/**
 * Never copied: phones are told that all the server knows of them is gone when they switch warnings off, and a backup
 * is kept for a month. They register again by themselves, and the server makes the table anew.
 * Nor who is just on the way through a first sign-in with Google, with their address, or has a code in their mailbox,
 * nor what a device was asked to sign: that's over in an hour. Nor to whom a mail went, which is over in a day.
 * Nor the pictures strangers send with a report (src/lib/issues.ts): they can be 200 MB, and deleted ones shouldn't live on here.
 */
export const LEFT_OUT = ["push_registrations", "pending_sign_ins", "sign_in_codes", "passkey_challenges", "sent_mails", "issue_pictures"];

/** Every table but those, and the indexes. */
export async function readTables(db: Pick<Client, "execute">): Promise<{ tables: Table[]; indexes: string[] }> {
  const master = await db.execute("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_litestream%' ORDER BY type DESC, name");
  const tables: Table[] = [];
  const indexes: string[] = [];
  for (const m of master.rows) {
    if (LEFT_OUT.includes(String(m.tbl_name))) continue;
    if (m.type === "index") indexes.push(String(m.sql));
    if (m.type !== "table") continue;
    const res = await db.execute(`SELECT * FROM ${quoteIdent(String(m.name))}`);
    tables.push({ name: String(m.name), sql: String(m.sql), columns: res.columns, rows: res.rows.map((r) => res.columns.map((c) => r[c] as Value)) });
  }
  return { tables, indexes };
}

const why = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The run's log is public as well: nothing in it names the database's address. */
export function withoutAddress(said: string, url: string | undefined): string {
  if (!url) return said;
  const host = /^[a-z]+:\/\/([^/?#]+)/i.exec(url)?.[1];
  return [url, ...(host ? [host, host.split(":")[0]!] : [])].reduce((s, part) => s.replaceAll(part, "(the database's address)"), said);
}

/** `run`, up to three times: the next backup is a day away. */
export async function again<T>(run: () => Promise<T>, waits: readonly number[] = [15_000, 60_000], say = why): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await run();
    } catch (err) {
      if (waits[i] === undefined) throw err;
      console.log(`The database didn't answer (${say(err)}). Trying again in ${waits[i]! / 1000} seconds.`);
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}

/**
 * Restores a backup's file into an empty database, and throws unless every table comes back with all its rows as they
 * were. What it says goes into a public log: no names of tables, no numbers of rows, and not the database's own words,
 * which can have a piece of somebody's row in them.
 */
export async function tryRestore(file: Buffer, pass: string, tables: readonly Table[], indexes: readonly string[]): Promise<void> {
  const { createClient } = await import("@libsql/client");
  const db = createClient({ url: ":memory:" });
  try {
    const sql = decrypt(file, pass).toString();
    await db.executeMultiple(sql).catch(() => {
      throw new Error("The backup can't be restored: the empty database didn't take it. To see why, make one on your own computer (scripts/backup-db.ts) and load it there.");
    });
    const back = await readTables(db);
    const lines = (t: Table | undefined) => t?.rows.map((r) => r.map(literal).join()).sort();
    const other = tables.filter((t) => lines(t)!.join("\n") !== lines(back.tables.find((b) => b.name === t.name))?.join("\n")).length;
    if (other) throw new Error(`The backup doesn't restore as it was: ${other} of ${tables.length} tables came back with other rows, or not at all.`);
    if (back.tables.length !== tables.length || back.indexes.length !== indexes.length) throw new Error("The backup doesn't restore as it was: not the same tables and indexes.");
  } finally {
    db.close();
  }
}

export async function backup(env: Record<string, string | undefined>, connect?: () => Pick<Client, "execute">) {
  const url = env.DATABASE_URL || env.TURSO_DATABASE_URL;
  const pass = env.BACKUP_PASSPHRASE;
  if (!url || !pass) throw new Error("Set the DATABASE_URL (+ DATABASE_AUTH_TOKEN) and BACKUP_PASSPHRASE secrets.");
  if (pass.length < SHORTEST_PASSPHRASE) throw new Error(`BACKUP_PASSPHRASE is too short: ${SHORTEST_PASSPHRASE} characters at least, made by a password manager. Anybody can download the backup and try to guess it.`);
  const { createClient } = await import("@libsql/client/web");
  const open = connect ?? (() => createClient({ url, authToken: env.DATABASE_AUTH_TOKEN || env.TURSO_AUTH_TOKEN || undefined }));
  const { tables, indexes } = await again(() => readTables(open()), undefined, (err) => withoutAddress(why(err), url));
  // The app makes its tables at its first start: an empty database is the wrong one.
  if (!tables.some((t) => t.rows.length)) throw new Error("The database has no rows at all. DATABASE_URL may be another one's address.");
  const sql = dumpSql(tables, indexes);
  const out = env.BACKUP_OUT || "backup.sql.gz.enc";
  writeFileSync(out, encrypt(Buffer.from(sql), pass));
  // What lies on the disk, not what is still in memory. One that doesn't restore isn't left there to be kept as a backup.
  await tryRestore(readFileSync(out), pass, tables, indexes).catch((err: unknown) => {
    rmSync(out, { force: true });
    throw err;
  });
  const said = `${tables.length} tables. Restored into an empty database, all of them came back the same.`;
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `## Backed up\n\n${said}\n`);
  console.log(`Backed up ${said}`);
}

function decryptFile(env: Record<string, string | undefined>, file: string, out?: string) {
  if (!env.BACKUP_PASSPHRASE) throw new Error("Set BACKUP_PASSPHRASE to the backup's passphrase.");
  const dest = out || file.replace(/\.gz\.enc$/, "") || `${file}.sql`;
  writeFileSync(dest, decrypt(readFileSync(file), env.BACKUP_PASSPHRASE));
  console.log(`Decrypted to ${dest}.`);
}

if (process.argv[1]?.endsWith("backup-db.mjs")) {
  const [cmd, file, out] = process.argv.slice(2);
  (cmd === "decrypt" ? Promise.resolve().then(() => decryptFile(process.env, file!, out)) : backup(process.env)).catch((err: unknown) => {
    console.error(`::error::${withoutAddress(why(err), process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL)}`);
    process.exit(1);
  });
}
