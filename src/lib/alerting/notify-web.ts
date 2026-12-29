"use client";

import { desktopBridge } from "../native/desktop";
import { wasSwitchedOn } from "../push/store";
import { showNote } from "../push/show";
import { sayTold } from "../warning-told";
import type { AppNotification } from "./types";

/**
 * Browser notifications (web and the Windows app). Android uses the
 * background runner's native notifications instead (lib/native/runner-bridge).
 */
export const webNotificationsSupported = () => typeof window !== "undefined" && "Notification" in window;

export function webPermission(): NotificationPermission | "unsupported" {
  return webNotificationsSupported() ? Notification.permission : "unsupported";
}

/** Fired on window whenever the app asks for, or learns, a new notification permission. */
export const PERMISSION_EVENT = "stormcentral:notify-permission";
export const announcePermission = () => window.dispatchEvent(new Event(PERMISSION_EVENT));

export async function requestWebPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!webNotificationsSupported()) return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  const p = await Notification.requestPermission();
  announcePermission();
  return p;
}

/**
 * Re-reads permission when it may have changed: after our own prompts, when
 * the user changes it in site settings (Permissions API), and on focus.
 */
export function subscribePermission(cb: () => void) {
  window.addEventListener(PERMISSION_EVENT, cb);
  window.addEventListener("focus", cb);
  let status: PermissionStatus | null = null;
  void navigator.permissions
    ?.query({ name: "notifications" as PermissionName })
    .then((s) => {
      status = s;
      s.addEventListener("change", cb);
    })
    .catch(() => {});
  return () => {
    window.removeEventListener(PERMISSION_EVENT, cb);
    window.removeEventListener("focus", cb);
    status?.removeEventListener("change", cb);
  };
}

const tagOf = (id: number) => `stormcentral-${id}`;

/** Those this page has showing itself, by id: in the desktop apps, or while there's no service worker. After the page is loaded again they can't be reached. */
const showing = new Map<number, { note: Notification; since: number }>();

/** How long the service worker may take before the page does it itself. No browser is known that never answers, but every later check would wait for it. */
const WORKER_MS = 4000;
/** And where the page can't: then only the worker is left. */
const ONLY_WORKER_MS = 30_000;
/** For a minute after it has left one waiting: a warning has up to four notifications to look for. One that is well answers within a few. */
const SOON_MS = 250;
let lateUntil = 0;
function inTime<T, L>(answer: Promise<T>, late: L, ms = Date.now() < lateUntil ? SOON_MS : WORKER_MS): Promise<T | L> {
  let timer: ReturnType<typeof setTimeout>;
  const over = new Promise<L>((r) => {
    timer = setTimeout(() => {
      if (ms > SOON_MS) lateUntil = Date.now() + 60_000;
      r(late);
    }, ms);
  });
  return Promise.race([answer, over]).finally(() => clearTimeout(timer));
}

/** Safari has neither tags nor times: ours are in the notification's data. */
const about = (note: Notification) => (note.data as { tag?: string; at?: number } | null) ?? {};
const inWorker = async (reg: ServiceWorkerRegistration | undefined, id: number) => ((await reg?.getNotifications?.()) ?? []).filter((note) => (about(note).tag ?? note.tag) === tagOf(id));
const registration = async () => navigator.serviceWorker?.getRegistration().catch(() => undefined);

/** The desktop app's own, which outlive this page: one can be pressed, changed and taken down whoever told of it. */
const byApp = () => (wasSwitchedOn() ? undefined : desktopBridge()?.notifications);

/** Not in the desktop apps, unless our server wakes them: there the worker has none, and mustn't be waited for. */
const byWorker = () => wasSwitchedOn() || !desktopBridge();

/** Shows a notification; clicking it brings the app (or the hidden desktop window) forward. False when it isn't allowed or nothing can show it. */
export async function showWebNotification(n: AppNotification, silent = false): Promise<boolean> {
  if (webPermission() !== "granted") return false;
  if (n.kind === "warning" && !silent) sayTold();
  const app = byApp();
  if (app) return app.show({ tag: tagOf(n.id), title: n.title, body: n.body, silent, stays: n.kind === "warning" });
  const options: NotificationOptions = {
    body: n.body,
    // Not the worker's: by the standard a late one of its own would take this one's place, and is closed then.
    tag: `${tagOf(n.id)}-page`,
    ...(silent && { silent }),
    // Browsers don't show an SVG here. The badge is the white mark in Android's status bar.
    icon: "/icon-192.png",
    badge: "/notification-96.png",
    requireInteraction: n.kind === "warning",
  };
  /** The page has shown its own meanwhile: one that comes later is one too many, and nobody would take it down. */
  let shown = false;
  const show = async () => {
    const reg = await registration();
    if (!reg || shown) return false;
    const at = Date.now();
    // One this page showed itself, before the worker was there: it isn't in the worker's list, and would stay beside the new one.
    showing.get(n.id)?.note.close();
    const done = await showNote(reg, { title: n.title, body: n.body, silent, stay: n.kind === "warning", data: { tag: tagOf(n.id), at } }, () => !shown).then(() => true, () => false);
    if (shown) for (const note of await inWorker(reg, n.id).catch(() => [])) if (about(note).at === at) note.close();
    return done;
  };
  // Through the service worker where there is one: it can only take down and replace what it has shown itself, and after the
  // page is loaded again nobody else knows of one from before. Not in the desktop apps: there a click has to bring back the
  // hidden window. (With our server waking this browser, always.)
  // One that doesn't answer in time mustn't cost the warning.
  const asked = byWorker() ? show() : null;
  if (asked && (await inTime(asked, false))) return true;
  try {
    const note = new Notification(n.title, options);
    shown = true;
    showing.set(n.id, { note, since: Date.now() });
    note.onclose = () => {
      if (showing.get(n.id)?.note === note) showing.delete(n.id);
    };
    note.onclick = () => {
      window.focus();
      (window as { stormcentralDesktop?: { showWindow?: () => void } }).stormcentralDesktop?.showWindow?.();
      note.close();
    };
    return true;
  } catch {
    // Mobile browsers (Chrome on Android) only allow notifications through the service worker.
    return inTime(asked ?? show(), false, ONLY_WORKER_MS);
  }
}

/**
 * A notification that's still showing says this from now on, without a sound, or goes away, if it was there before
 * `listAt`, the time of the list that says so: an older one still has an emergency as the warning it was. Without a time
 * it's only changed. Nothing happens to one that was closed. False: one was left up, since it's newer than that list, or nobody can say.
 */
export async function replaceWebNotification(id: number, n: AppNotification | null, listAt: number): Promise<boolean> {
  const app = byApp();
  if (app) {
    const one = (await app.showing()).find((x) => x.tag === tagOf(id));
    if (!one) return true;
    if (n) {
      if (!(one.at >= listAt) && (one.title !== n.title || one.body !== n.body)) await showWebNotification({ ...n, id }, true);
      return true;
    }
    if (!(one.at < listAt)) return false;
    app.close(one.tag);
    return true;
  }
  const mine = showing.get(id);
  // Both: the worker may have one from before the page was loaded, or that came up late.
  const theirs = byWorker() ? await inTime(registration().then((reg) => inWorker(reg, id)), null) : [];
  // Nobody can say whether it's still up.
  if (!mine && !theirs) return false;
  const up = [...(mine ? [mine] : []), ...(theirs ?? []).map((note) => ({ note, since: about(note).at ?? (note as { timestamp?: number }).timestamp ?? 0 }))];
  if (!n) {
    for (const { note, since } of up) if (since < listAt) note.close();
    // While the worker doesn't answer, it may still have one.
    return !!theirs && up.every(({ since }) => since < listAt);
  }
  // The same tag: it takes the place of the one before.
  if (up.some(({ note, since }) => !(since >= listAt) && (note.title !== n.title || note.body !== n.body))) await showWebNotification({ ...n, id }, true);
  return true;
}
