import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { userSettings } from "../db/schema";
import { validateSettings, type SyncedSettings } from "../sync/settings";

export interface StoredSettings {
  data: SyncedSettings;
  /** When the device that sent them last changed them (epoch ms). */
  changedAt: number;
}

async function readRow(userId: string) {
  const db = await getDb();
  return (await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1))[0];
}

function readSettings(row: Awaited<ReturnType<typeof readRow>>): StoredSettings | null {
  if (!row) return null;
  try {
    const data = validateSettings(JSON.parse(row.data));
    return data && { data, changedAt: row.changedAt };
  } catch {
    return null; // a damaged row reads as none
  }
}

/** A person's synced settings, or null when they have none (or the row can't be read). */
export async function getSettings(userId: string): Promise<StoredSettings | null> {
  return readSettings(await readRow(userId));
}

/**
 * Keep these settings, unless another device got there first: then nothing is
 * written and the account's come back instead. That's when they aren't the
 * ones this device joined its own with (`seen`, their changedAt), or, from a
 * device that doesn't say, when they were changed later.
 */
export async function putSettings(
  userId: string,
  data: SyncedSettings,
  changedAt: number,
  { seen, now = Date.now() }: { seen?: number; now?: number } = {},
): Promise<{ ok: true; changedAt: number } | { ok: false; current: StoredSettings }> {
  const row = await readRow(userId);
  const current = readSettings(row);
  if (current && (seen === undefined ? current.changedAt > changedAt : current.changedAt !== seen)) return { ok: false, current };
  // Every change gets a stamp of its own, later than the last: other devices know it by that.
  const at = Math.max(changedAt, (row?.changedAt ?? -1) + 1);
  const db = await getDb();
  const fields = { data: JSON.stringify(data), changedAt: at, updatedAt: now };
  const written = await db
    .insert(userSettings)
    .values({ userId, ...fields })
    // Not over a change that landed since the look above.
    .onConflictDoUpdate({ target: userSettings.userId, set: fields, setWhere: eq(userSettings.changedAt, row?.changedAt ?? -1) })
    .returning({ userId: userSettings.userId });
  if (written.length) return { ok: true, changedAt: at };
  const newer = await getSettings(userId);
  return newer ? { ok: false, current: newer } : putSettings(userId, data, changedAt, { now });
}

export async function deleteSettings(userId: string) {
  const db = await getDb();
  await db.delete(userSettings).where(eq(userSettings.userId, userId));
}
