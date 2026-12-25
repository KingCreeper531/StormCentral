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

/** How long the service worker may take. No browser is known that never answers, but every later check would wait for it. */
const WORKER_MS = 4000;
const inTime = <T, L>(answer: Promise<T>, late: L): Promise<T | L> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([answer, new Promise<L>((r) => (timer = setTimeout(() => r(late), WORKER_MS)))]).finally(() => clearTimeout(timer));
};

/** Shows a notification; clicking it brings the app (or the hidden desktop window) forward. False when it isn't allowed or nothing can show it. */
export async function showWebNotification(n: AppNotification, silent = false): Promise<boolean> {
  if (webPermission() !== "granted") return false;
  if (n.kind === "warning" && !silent) sayTold();
  const options: NotificationOptions = {
    body: n.body,
    tag: tagOf(n.id),
    ...(silent && { silent }),
    // Browsers don't show an SVG here. The badge is the white mark in Android's status bar.
    icon: "/icon-192.png",
    badge: "/notification-96.png",
    requireInteraction: n.kind === "warning",
  };
  const show = async () => {
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    const note = { title: n.title, body: n.body, silent, stay: n.kind === "warning", data: { tag: tagOf(n.id), at: Date.now() } };
    if (!reg) return false;
    // One this page showed itself, before the worker was there: it isn't in the worker's list, and would stay beside the new one.
    showing.get(n.id)?.note.close();
    return showNote(reg, note).then(() => true, () => false);
  };
  // Through the service worker where there is one: it can only take down and replace what it has shown itself, and after the
  // page is loaded again nobody else knows of one from before. Not in the desktop apps: there a click has to bring back the
  // hidden window. (With our server waking this browser, always.)
  // One that doesn't answer mustn't cost the warning: at worst it's there twice.
  if ((wasSwitchedOn() || !desktopBridge()) && (await inTime(show(), false))) return true;
  try {
    const note = new Notification(n.title, options);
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
    return inTime(show(), false);
  }
}

/**
 * A notification that's still showing says this from now on, without a sound, or goes away, if it was there before
 * `listAt`, the time of the list that says so: an older one still has an emergency as the warning it was. Without a time
 * it's only changed. Nothing happens to one that was closed. False: one was left up, since it's newer than that list.
 */
export async function replaceWebNotification(id: number, n: AppNotification | null, listAt: number): Promise<boolean> {
  let done = true;
  const mine = showing.get(id);
  const listed = async () => (await (await navigator.serviceWorker?.getRegistration().catch(() => undefined))?.getNotifications?.()) ?? [];
  const inWorker = mine ? [] : await inTime(listed(), null);
  // Nobody can say whether it's still up.
  if (!inWorker) return false;
  // Safari has neither tags nor times: ours are in the notification's data.
  const about = (note: Notification) => (note.data as { tag?: string; at?: number } | null) ?? {};
  const theirs = inWorker
    .filter((note) => (about(note).tag ?? note.tag) === tagOf(id))
    .map((note) => ({ note, since: about(note).at ?? (note as { timestamp?: number }).timestamp ?? 0 }));
  for (const { note, since } of mine ? [mine] : theirs) {
    if (!n) {
      if (since < listAt) note.close();
      else done = false;
    }
    // The same tag: it takes the place of the one before.
    else if (!(since >= listAt) && (note.title !== n.title || note.body !== n.body)) await showWebNotification({ ...n, id }, true);
  }
  return done;
}
