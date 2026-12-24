"use client";

/**
 * Warnings that our server sends to this browser while the app is closed: switching that on and off, and staying
 * registered. The service worker's side is worker.ts; what both keep is in store.ts.
 */
import { create } from "zustand";
import { isPast, trueNow } from "../feeds/true-time";
import { announcePermission, webPermission } from "../alerting/notify-web";
import { watchedPlaces } from "../alerting/watch";
import { askServer, register, registrationOf, RENEW_MS } from "./registration";
import { closeOld } from "./show";
import { pushStore, type PushConfig, type PushState } from "./store";
import { zonesFor } from "./zones";

/** What the page knows of it, for the settings. `state`: undefined until it has been read, null when it was never switched on. */
export const useWebPush = create<{ state: PushState | null | undefined }>(() => ({ state: undefined }));

async function keep(state: PushState | undefined) {
  await pushStore.set("state", state);
  try {
    // For the next visit: what keeps this going is loaded at once then (components/alerts/push-keeper.tsx).
    if (state) localStorage.setItem("stormcentral:push", "1");
    else localStorage.removeItem("stormcentral:push");
  } catch {
    /* No storage: it's loaded a little later. */
  }
  useWebPush.setState({ state: state ?? null });
}

export async function readState(): Promise<PushState | null> {
  const state = (await pushStore.get("state").catch(() => undefined)) ?? null;
  useWebPush.setState({ state });
  return state;
}

/** Our server's public key; null where browsers aren't served, undefined without an answer. */
export async function serverKey(): Promise<string | null | undefined> {
  try {
    const res = await fetch("/api/push/key?for=browser", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (res.status === 404) return null;
    const { key } = (await res.json()) as { key?: string };
    return res.ok && key ? key : undefined;
  } catch {
    return undefined;
  }
}

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sameKey = (sub: PushSubscription, key: string) => {
  const has = sub.options.applicationServerKey;
  const want = bytes(key);
  return !has || (has.byteLength === want.length && new Uint8Array(has).every((b, i) => b === want[i]));
};

/** An address at the browser's push service: the one there is, or a new one if it's for another key or gone. */
async function subscription(key: string): Promise<PushSubscription> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const has = await pushManager.getSubscription();
  if (has && sameKey(has, key)) return has;
  await has?.unsubscribe();
  // Apple and Google only allow messages that are shown, every one of them.
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
}

const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Switches it on. Call it straight from a press: only then may a page ask for permission. `key` is known by then, since
 * asking for it first would take too long for that. Says what became of the permission.
 */
export async function switchOn(key: string, cfg: PushConfig): Promise<NotificationPermission> {
  const permission = await Notification.requestPermission();
  announcePermission();
  if (permission !== "granted") return permission;
  const was = await pushStore.get("state").catch(() => undefined);
  const state: PushState = { on: true, token: was?.token ?? newToken() };
  try {
    await subscription(key);
  } catch {
    await keep({ ...state, problem: "browser" });
    return permission;
  }
  await keep(state);
  await stayRegistered(cfg, true);
  return permission;
}

/** Tells our server to forget this browser. Until it says it has, that's asked for again whenever the app is open. */
async function leave(state: PushState): Promise<PushState | undefined> {
  const gone = await askServer("registration", "DELETE", state.token).then((r) => r.status === 204, () => false);
  if (state.on) return { on: true, token: state.token, ...(!gone && { leaving: true }) };
  return gone ? undefined : { ...state, leaving: true };
}

export async function switchOff(): Promise<void> {
  const state = await pushStore.get("state");
  if (!state) return;
  const off: PushState = { on: false, token: state.token, leaving: true };
  await keep(off);
  const reg = await navigator.serviceWorker.getRegistration();
  await (await reg?.pushManager.getSubscription())?.unsubscribe().catch(() => false);
  for (const key of ["config", "heard", "zones", "zonesAt", "told", "spots"] as const) await pushStore.set(key, undefined).catch(() => {});
  await keep(await leave(off));
}

let working: Promise<void> = Promise.resolve();

/** Keeps our server and the service worker up to date: when the app opens, when a setting changes, and once a day. */
export function stayRegistered(cfg: PushConfig, now = false): Promise<void> {
  return (working = working.catch(() => {}).then(() => update(cfg, now)));
}

async function update(cfg: PushConfig, atOnce: boolean) {
  const state = await readState();
  if (!state) return;
  if (!state.on) return void (state.leaving && (await keep(await leave(state))));
  const { settings, places, units, clock, lang } = cfg;
  await pushStore.set("config", { settings, places, units, clock, lang });
  const reg = await navigator.serviceWorker.ready;
  await closeOld(reg, (end) => isPast(end, trueNow()));

  const watched = watchedPlaces(cfg);
  if (webPermission() !== "granted" || !settings.enabled || !watched.length) {
    if (state.registered || state.leaving) await keep(await leave(state));
    return;
  }
  void zonesFor(watched, pushStore, Date.now()).catch(() => {});

  const due = atOnce || Date.now() - (state.registeredAt ?? 0) > RENEW_MS;
  let sub = await reg.pushManager.getSubscription();
  if (!sub || due || state.problem) {
    const key = await serverKey();
    if (key === null) return keep({ ...state, problem: "off" });
    if (!key) return keep({ ...state, problem: "server" });
    try {
      sub = await subscription(key);
    } catch {
      // The browser took it away, and a new one takes a press.
      return keep({ ...state, problem: "lost" });
    }
  }
  const body = registrationOf(cfg, sub.toJSON());
  if (!body) return state.registered ? keep(await leave(state)) : undefined;
  if (!due && !state.problem && state.registered === body) return;
  const next = await register({ ...state, leaving: undefined }, body, Date.now());
  // A message may have come meanwhile, and noted that.
  const { heardAt, test } = (await pushStore.get("state")) ?? state;
  await keep({ ...next, ...(heardAt && { heardAt }), ...(test && { test }) });
}

export type TestResult = "sent" | "again" | "limit" | "off" | "failed";

/** Asks our server for a test, now or in so many seconds. */
export async function askForTest(delay: 0 | 20): Promise<TestResult> {
  const state = await readState();
  if (!state?.on) return "failed";
  try {
    const res = await askServer("test", "POST", state.token, JSON.stringify({ delay }));
    if (res.ok) {
      const { sentAt } = (await res.json()) as { sentAt: number };
      const now = (await pushStore.get("state")) ?? state;
      // One without a wait can be here before this answer.
      if (!(now.test?.at === sentAt)) await keep({ ...now, test: { at: sentAt } });
      else await readState();
      return "sent";
    }
    const { off } = (await res.json().catch(() => ({}))) as { off?: boolean };
    return res.status === 404 ? (off ? "off" : "again") : res.status === 429 ? "limit" : "failed";
  } catch {
    return "failed";
  }
}

/** The place of a warning that was tapped just now, once. */
export async function tappedPlace(now = Date.now()) {
  const place = await pushStore.get("open").catch(() => undefined);
  if (!place) return null;
  await pushStore.set("open", undefined);
  return now - place.at < 60_000 ? place : null;
}
