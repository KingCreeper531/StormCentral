import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Client } from "@libsql/client";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { drizzle } from "drizzle-orm/libsql/web";
import { COLUMN_MIGRATIONS, SCHEMA_SQL, schema } from "./schema";

export type Db = LibSQLDatabase<typeof schema>;

interface DbHandle {
  client: Client;
  db: Db;
}

/**
 * Lazily opens the database and applies the idempotent schema exactly once
 * per process. Local dev uses an embedded SQLite file; set DATABASE_URL to a
 * libsql:// (Turso) URL for serverless deployments.
 * Stored on globalThis so dev-mode HMR doesn't leak a pool per reload.
 *
 * Only a local file needs the native SQLite driver, so it's loaded just for
 * that; a remote database goes through the plain-fetch web client. Vercel
 * builds leave the native driver (~20 MB per function, per deployment) out
 * entirely (next.config.ts).
 */
const g = globalThis as typeof globalThis & { __stormcentralDb?: Promise<DbHandle> };

/**
 * A database that takes requests but never answers would otherwise hold each for five minutes (Node's own limit), and
 * whoever is signed in would wait that long for what needs no account.
 */
const ANSWER_WITHIN_MS = 10_000;
const impatientFetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const enough = AbortSignal.timeout(ANSWER_WITHIN_MS);
  const signal = init?.signal ?? (input instanceof Request ? input.signal : null);
  return fetch(input, { ...init, signal: signal ? AbortSignal.any([signal, enough]) : enough });
};

async function connect(url: string, authToken?: string): Promise<Client> {
  if (url.startsWith("file:") || url === ":memory:") {
    if (process.env.VERCEL) throw new Error("A file: DATABASE_URL can't work on Vercel: set DATABASE_URL to a Turso (libSQL) database.");
    const file = url.slice("file:".length);
    if (file && !file.startsWith(":memory:")) mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    return (await import("@libsql/client")).createClient({ url, authToken });
  }
  return (await import("@libsql/client/web")).createClient({ url, authToken, fetch: impatientFetch });
}

export async function openDb(url: string, authToken?: string): Promise<DbHandle> {
  const client = await connect(url, authToken);
  await client.executeMultiple(SCHEMA_SQL);
  for (const m of COLUMN_MIGRATIONS) {
    const cols = await client.execute(`PRAGMA table_info(${m.table})`);
    if (!cols.rows.some((r) => r.name === m.column)) await client.execute(m.sql);
  }
  return { client, db: drizzle({ client, schema }) };
}

/** The configured database's address, if there is one. */
export const databaseUrl = () => process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || undefined;

/**
 * DATABASE_URL / DATABASE_AUTH_TOKEN, or the TURSO_* names that Vercel's Turso
 * integration sets, so either pair works.
 */
function dbConfig(): { url: string; authToken?: string } {
  const url = databaseUrl();
  const authToken = process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || undefined;
  if (url) return { url, authToken };
  // Serverless hosts have no writable disk for the local SQLite fallback.
  if (process.env.VERCEL) throw new Error("No database configured: set DATABASE_URL (or TURSO_DATABASE_URL) to a Turso (libSQL) database.");
  return { url: "file:./data/stormcentral.db" };
}

export async function getDb(): Promise<Db> {
  g.__stormcentralDb ??= Promise.resolve()
    .then(() => {
      const { url, authToken } = dbConfig();
      return openDb(url, authToken);
    })
    .catch((err) => {
      g.__stormcentralDb = undefined; // allow a retry on the next request
      throw err;
    });
  return (await g.__stormcentralDb).db;
}
