/** Showing notifications through the service worker, from there and from the page. */
import type { Note, NoteData } from "./tell";

declare global {
  interface Navigator {
    /** Only in Chromium. */
    userAgentData?: object;
  }
  interface WorkerNavigator {
    userAgentData?: object;
  }
}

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
 * make no sound for a second one. `needed`: asked right before, as the browser may have taken its time until then.
 */
export async function showNote(reg: ServiceWorkerRegistration, { title, body, silent, stay = !silent, data, instead = [] }: Note, needed = () => true): Promise<void> {
  const gone = new Set([data.tag, ...instead]);
  for (const n of await notesIn(reg)) if (gone.has(tagIn(n))) n.close();
  if (!needed()) return;
  // Browsers don't show an SVG here. The badge is the white mark in Android's status bar.
  const options = { body, tag: data.tag, data, silent, icon: "/icon-192.png", badge: "/notification-96.png", requireInteraction: stay };
  await reg.showNotification(title, options);
  // Right after another version of the service worker has taken over, Chromium says now and then that it has shown one and
  // hasn't: then it isn't in the list, and the second try works. Had it been there after all, this one takes its place without
  // a sound, by the tag. Only there: Safari knows no tags and would show two.
  if (navigator.userAgentData && !(await notesIn(reg)).some((n) => tagIn(n) === data.tag)) await reg.showNotification(title, options);
}

/** Closes those whose time is over. `isPast`: by a clock that is right; this device's own may not be. */
export async function closeOld(reg: ServiceWorkerRegistration, isPast: (end: number) => boolean): Promise<void> {
  for (const n of await notesIn(reg)) {
    const { ends } = (n.data as Partial<NoteData> | null) ?? {};
    if (ends && isPast(ends)) n.close();
  }
}
