"use client";
/**
 * Whether this device's settings sync with an account, and how that goes: what every page needs to know. The sync
 * itself (./client) brings every synced store with it, so it's only loaded where sync is on.
 */

export const META_KEY = "stormcentral:sync:v1";

export interface Meta {
  /** Sync is on for this account on this device. */
  userId: string | null;
  /** When this device's synced settings last changed (epoch ms). */
  changedAt: number;
  /** The settings both sides last agreed on, as a fingerprint. */
  agreed: string;
}

export const NO_META: Meta = { userId: null, changedAt: 0, agreed: "" };

export function readMeta(): Meta {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? "null") as Partial<Meta> | null;
    return { userId: typeof m?.userId === "string" ? m.userId : null, changedAt: Number(m?.changedAt) || 0, agreed: typeof m?.agreed === "string" ? m.agreed : "" };
  } catch {
    return NO_META;
  }
}

/** Sync is on here for this account. */
export const syncOnFor = (userId: string | null | undefined) => !!userId && readMeta().userId === userId;
