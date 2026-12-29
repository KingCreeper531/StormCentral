// @ts-check
/**
 * The app's notifications, whoever tells of something: the page (desktopBridge().notifications) or the watcher while the page
 * is put away (rest.mjs). A page takes hold of its own only as long as it's there. Kept here, one can be pressed, changed
 * and taken down by whoever comes after.
 */
import { Notification } from "electron";
import { appIcon } from "./tray.mjs";

/** Windows takes a notification and says a moment later that it isn't shown. So long nobody notes it as told. */
export const REFUSED_WITHIN_MS = 500;
const MOST = 2000;

/** @typedef {{ tag: string, title: string, body: string, silent: boolean, stays: boolean }} Note */

/** From the page: only what it should be. @param {unknown} v @returns {Note | null} */
export function parseNote(v) {
  if (!v || typeof v !== "object") return null;
  const { tag, title, body, silent, stays } = /** @type {Record<string, unknown>} */ (v);
  if (!isTag(tag) || typeof title !== "string" || typeof body !== "string" || typeof silent !== "boolean" || typeof stays !== "boolean") return null;
  return { tag, title: title.slice(0, MOST), body: body.slice(0, MOST), silent, stays };
}
/** @param {unknown} v @returns {v is string} */
export const isTag = (v) => typeof v === "string" && /^stormcentral-\d{1,20}$/.test(v);

/** @param {{ open: () => void, told?: () => void, refused?: () => void, log: (line: string) => void }} around */
export function createNotes({ open, told, refused, log }) {
  /** Those on the screen. One that nobody holds can't be pressed any more. @type {Map<string, { note: Notification, title: string, body: string, at: number }>} */
  const showing = new Map();
  /** Windows doesn't say "closed" of one that the app takes down itself. @param {string} tag */
  function close(tag) {
    const up = showing.get(tag);
    showing.delete(tag);
    up?.note.close();
  }
  return {
    /** False when this system has none. `no`: it wasn't shown after all. @param {Note} n @param {() => void} no */
    show({ tag, title, body, silent, stays }, no) {
      told?.();
      if (!Notification.isSupported()) return false;
      const note = new Notification({ title, body, silent, icon: appIcon(), timeoutType: stays ? "never" : "default", ...(stays && { urgency: "critical" }) });
      const before = showing.get(tag);
      showing.set(tag, { note, title, body, at: Date.now() });
      before?.note.close();
      note.on("click", () => (open(), showing.get(tag)?.note === note ? close(tag) : note.close()));
      note.on("close", () => showing.get(tag)?.note === note && showing.delete(tag));
      note.on("failed", (_e, error) => {
        log(`notification failed: ${error}`);
        if (showing.get(tag)?.note === note) showing.delete(tag);
        refused?.();
        no();
      });
      note.show();
      return true;
    },
    close,
    list: () => [...showing].map(([tag, { title, body, at }]) => ({ tag, title, body, at })),
  };
}
