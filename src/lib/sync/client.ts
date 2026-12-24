"use client";
/**
 * Keeps this device's settings (lib/sync/settings.ts) in step with the
 * signed-in account. Changes here go up a moment after they settle; the
 * account's are fetched when the app opens, comes back into view, and every
 * few minutes. When both sides changed, each setting only one of them changed
 * stays changed, and one that both changed goes to the later change. Applying the
 * account's settings rewrites the stores' saved state, and each store takes over
 * what they changed there, through its own checks; that never counts as a change
 * here. The rest of the saved state can be another tab's (another place, another
 * map) and stays out of this one, which may be on air.
 */
import { create } from "zustand";
import { useAddonsStore } from "@/store/addons-store";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useGisStore } from "@/store/gis-store";
import { useLayerStore } from "@/store/layer-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { usePaletteStore } from "@/store/palette-store";
import { useProStore } from "@/store/pro-store";
import { takeSettings, type TakingStore } from "@/store/shared-storage";
import { mergeChanges, sameJson } from "../merge";
import { applySettings, collect, fingerprint, SECTIONS, type SectionId, type SyncedSettings } from "./settings";

interface PersistedStore extends TakingStore {
  getState: () => unknown;
  subscribe: (listener: () => void) => () => void;
}

const STORES: Record<SectionId, PersistedStore> = {
  app: useAppStore,
  mapStyle: useMapStyleStore,
  palettes: usePaletteStore,
  pro: useProStore,
  alerts: useAlertsStore,
  addons: useAddonsStore,
  layers: useGisStore,
  radarLayers: useLayerStore,
  broadcast: useBroadcastStore,
};

// ── What this device remembers about syncing ────────────────────────────────

const META_KEY = "stormcentral:sync:v1";

interface Meta {
  /** Sync is on for this account on this device. */
  userId: string | null;
  /** When this device's synced settings last changed (epoch ms). */
  changedAt: number;
  /** The settings both sides last agreed on, as a fingerprint. */
  agreed: string;
}

const NO_META: Meta = { userId: null, changedAt: 0, agreed: "" };

function readMeta(): Meta {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? "null") as Partial<Meta> | null;
    return { userId: typeof m?.userId === "string" ? m.userId : null, changedAt: Number(m?.changedAt) || 0, agreed: typeof m?.agreed === "string" ? m.agreed : "" };
  } catch {
    return NO_META;
  }
}
function writeMeta(patch: Partial<Meta>) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify({ ...readMeta(), ...patch }));
  } catch {
    /* storage full or blocked: syncing still works this session */
  }
}

/** The settings both sides last agreed on, to tell which side changed what since. */
const BASE_KEY = "stormcentral:sync-base:v1";

/** Both sides hold these now. */
function agreeOn(settings: SyncedSettings, changedAt?: number) {
  writeMeta({ agreed: fingerprint(settings), ...(changedAt === undefined ? {} : { changedAt }) });
  try {
    localStorage.setItem(BASE_KEY, JSON.stringify(settings));
  } catch {
    // Storage full: an older one left behind no longer matches `agreed`, so it isn't used.
  }
}

/** What both sides last agreed on, or null when it isn't known (synced last by an older version). */
function agreedOn(remote: SyncedSettings): SyncedSettings | null {
  const { agreed } = readMeta();
  if (fingerprint(remote) === agreed) return remote;
  try {
    const base = JSON.parse(localStorage.getItem(BASE_KEY) ?? "null") as SyncedSettings | null;
    return base && fingerprint(base) === agreed ? base : null;
  } catch {
    return null;
  }
}

/** Sync is on here for this account. */
export const syncOnFor = (userId: string | null | undefined) => !!userId && readMeta().userId === userId;

// ── Status for the settings panel ───────────────────────────────────────────

export type SyncState = "off" | "syncing" | "synced" | "error";

export const useSyncStatus = create<{ state: SyncState; at: number | null; error: string | null }>()(() => ({ state: "off", at: null, error: null }));
const status = (state: SyncState, error: string | null = null) =>
  useSyncStatus.setState((s) => ({ state, error, at: state === "synced" ? Date.now() : s.at }));

// ── Talking to the account ──────────────────────────────────────────────────

interface Remote {
  data: SyncedSettings | null;
  changedAt: number;
}

async function fetchRemote(): Promise<Remote> {
  const res = await fetch("/api/settings", { credentials: "same-origin", cache: "no-store" });
  if (res.status === 401) throw new Error("Signed out");
  if (!res.ok) throw new Error(`The server said ${res.status}`);
  return (await res.json()) as Remote;
}

/**
 * Send settings up. `seen` is the change on the account they were joined with
 * (its `changedAt`): when another device got there since, the account's come
 * back instead. Without it, they do when they're newer.
 */
async function sendRemote(data: SyncedSettings, changedAt: number, seen?: number): Promise<{ ok: true; changedAt: number } | { ok: false; current: Remote }> {
  const res = await fetch("/api/settings", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ data, changedAt, seen }),
  });
  if (res.status === 409) return { ok: false, current: (await res.json()) as Remote };
  if (!res.ok) throw new Error(res.status === 413 ? "These settings are too big to keep on your account" : `The server said ${res.status}`);
  return { ok: true, changedAt: ((await res.json()) as { changedAt: number }).changedAt };
}

/** Remove the settings kept on the account. */
export async function forgetRemote() {
  const res = await fetch("/api/settings", { method: "DELETE", credentials: "same-origin" });
  if (!res.ok && res.status !== 204) throw new Error(`The server said ${res.status}`);
}

// ── Local settings ──────────────────────────────────────────────────────────

const local = () => collect((k) => localStorage.getItem(k));

let applying = false;

/** What changed in storage from `was` to `now`, laid over the settings as this tab has them. */
function takeChanges(id: SectionId, was: SyncedSettings, now: SyncedSettings) {
  const { pick, overlay } = SECTIONS.find((s) => s.id === id)!;
  const store = STORES[id];
  const state = store.getState() as never;
  const own = (store.persist?.getOptions().partialize?.(state) ?? state) as Record<string, unknown>;
  const mine = pick(own);
  // A setting that wasn't stored yet had its default, which this tab still has.
  const base = { ...mine, ...was.sections[id] };
  takeSettings(store, overlay(own, mergeChanges(base, now.sections[id] ?? {}, mine, "mine")));
}

/** Use the account's settings on this device. */
async function applyRemote(data: SyncedSettings) {
  applying = true;
  try {
    const was = local();
    const changed = applySettings(data, (k) => localStorage.getItem(k), (k, v) => localStorage.setItem(k, v));
    const now = local();
    for (const id of changed) takeChanges(id, was, now);
  } finally {
    // Store listeners run while they take it over; let them pass first.
    await Promise.resolve();
    applying = false;
  }
}

// ── The sync itself ─────────────────────────────────────────────────────────

let running: Promise<void> | null = null;
/** A change here not yet stamped (its push is waiting for edits to settle): when it started, else 0. */
let pendingSince = 0;
/** Asked again while a round was running: one more round after it, so a change made meanwhile isn't left behind. */
let again = false;

/** One round: fetch the account's settings, join them with ours, and send or use what the other side doesn't have. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = round().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

async function round() {
  const meta = readMeta();
  if (!meta.userId) return;
  status("syncing");
  try {
    let remote = await fetchRemote();
    // Each time another device sends something in between, join with that and try again.
    for (let i = 0; i < MAX_TRIES; i++) {
      const newer = await settle(remote);
      if (!newer) return status("synced");
      remote = newer;
    }
    throw new Error(BUSY);
  } catch (err) {
    status("error", (err as Error).message);
  }
}

const MAX_TRIES = 4;
const BUSY = "Another device changed the settings just now; try again";

/** Bring both sides to the same settings, or the account's again when they changed meanwhile. */
async function settle(remote: Remote): Promise<Remote | null> {
  const { changedAt, agreed } = readMeta();
  const mine = local();
  const mineAt = Math.max(changedAt, pendingSince) || Date.now();
  if (remote.data) {
    if (sameJson(mine, remote.data)) {
      agreeOn(mine);
      return null;
    }
    const later = remote.changedAt > mineAt ? "theirs" : "mine";
    const base = fingerprint(mine) === agreed ? mine : agreedOn(remote.data);
    const joined = base ? mergeChanges(base, mine, remote.data, later) : later === "theirs" ? remote.data : mine;
    if (sameJson(joined, remote.data)) {
      await take(remote as Remote & { data: SyncedSettings });
      return null;
    }
    if (!sameJson(joined, mine)) await applyRemote(joined);
  }
  // As the stores keep them (their checks may have tidied something).
  const ours = local();
  const sent = await sendRemote(ours, mineAt, remote.changedAt);
  if (!sent.ok) return sent.current;
  agreeOn(ours, sent.changedAt);
  return null;
}

async function take(remote: { data: SyncedSettings; changedAt: number }) {
  await applyRemote(remote.data);
  agreeOn(local(), remote.changedAt);
}

// ── Watching for changes ────────────────────────────────────────────────────

let stop: (() => void) | null = null;
const PUSH_AFTER_MS = 2500;
const PULL_EVERY_MS = 5 * 60_000;

/** Start keeping this device in step with the account (sync must be on for it). */
export function startSync() {
  if (stop || !readMeta().userId) return;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // When the first change of a burst happened: the later change wins a conflict, so it's
  // the time of the change, not of sending it.
  let firstAt = 0;
  const changed = () => {
    if (applying) return;
    if (!timer) firstAt = pendingSince = Date.now();
    else clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      pendingSince = 0;
      // Only when something that travels changed (a mode switch or a new location doesn't).
      if (fingerprint(local()) === readMeta().agreed) return;
      writeMeta({ changedAt: firstAt });
      void syncNow();
    }, PUSH_AFTER_MS);
  };
  const offs = Object.values(STORES).map((s) => s.subscribe(changed));
  const visible = () => {
    if (document.visibilityState === "visible") void syncNow();
  };
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("focus", visible);
  const every = setInterval(visible, PULL_EVERY_MS);
  void syncNow();
  stop = () => {
    offs.forEach((off) => off());
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("focus", visible);
    clearInterval(every);
    // A change still waiting to be sent (leaving the page right after it): note when it happened, so the next sync sends it.
    if (timer) {
      clearTimeout(timer);
      if (fingerprint(local()) !== readMeta().agreed) writeMeta({ changedAt: firstAt });
    }
    pendingSince = 0;
  };
}

export function stopSync() {
  stop?.();
  stop = null;
  status("off");
}

/**
 * Turn sync on for an account. `keep` says which settings win the first
 * time: the ones already on the account, or this device's. If that fails,
 * sync stays off and this rejects with the reason.
 */
export async function enableSync(userId: string, keep: "account" | "device"): Promise<void> {
  stopSync();
  writeMeta({ userId, agreed: "", changedAt: 0 });
  status("syncing");
  try {
    if (keep === "account") {
      const remote = await fetchRemote();
      if (remote.data) await take({ ...remote, data: remote.data });
      else await sendOurs(0);
    } else await sendOurs();
    status("synced");
    startSync();
  } catch (err) {
    // Off again, so the next launch doesn't start a sync whose first choice never happened.
    disableSync();
    throw err;
  }
}

/** This device's settings, whatever the account holds. */
async function sendOurs(seen?: number) {
  const mine = local();
  const sent = await sendRemote(mine, Date.now() + 1, seen);
  if (!sent.ok) throw new Error(BUSY);
  agreeOn(mine, sent.changedAt);
}

export function disableSync() {
  stopSync();
  writeMeta(NO_META);
  try {
    localStorage.removeItem(BASE_KEY);
  } catch {
    /* storage blocked */
  }
}

/** Whether the account holds settings, and whether they differ from this device's (to ask which to keep). */
export async function remoteDiffers(): Promise<{ has: boolean; differs: boolean }> {
  const remote = await fetchRemote();
  if (!remote.data) return { has: false, differs: false };
  return { has: true, differs: fingerprint(remote.data) !== fingerprint(local()) };
}
