/** Showing notifications through the service worker, from there and from the page. */
import type { Note, NoteData } from "./tell";

/** Safari's notifications have no tag, so ours is in their data too. */
const tagIn = (n: Notification) => (n.data as Partial<NoteData> | null)?.tag ?? n.tag;

const notesIn = async (reg: ServiceWorkerRegistration): Promise<Notification[]> => {
  try {
    return (await reg.getNotifications?.()) ?? [];
  } catch {
    return [];
  }
};

export const showingIn = async (reg: ServiceWorkerRegistration) => (await notesIn(reg)).map((n) => ({ tag: tagIn(n), title: n.title, body: n.body }));

/**
 * Shows it in place of the one with its tag. That one is closed first: Safari would keep both, and other browsers would
 * make no sound for a second one.
 */
export async function showNote(reg: ServiceWorkerRegistration, { title, body, silent, data, instead = [] }: Note, stay = !silent): Promise<void> {
  const gone = new Set([data.tag, ...instead]);
  for (const n of await notesIn(reg)) if (gone.has(tagIn(n))) n.close();
  // Browsers don't show an SVG here. The badge is the white mark in Android's status bar.
  await reg.showNotification(title, { body, tag: data.tag, data, silent, icon: "/icon-192.png", badge: "/notification-96.png", requireInteraction: stay });
}

/** Closes those whose time is over. */
export async function closeOld(reg: ServiceWorkerRegistration, now: number): Promise<void> {
  for (const n of await notesIn(reg)) if (((n.data as Partial<NoteData> | null)?.ends ?? Infinity) <= now) n.close();
}
